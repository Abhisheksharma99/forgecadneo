"""
AI-Based OpenSCAD Generator - NeoCad-Proven Approach via OpenRouter

All LLM calls go through OpenRouter for maximum model flexibility.
Uses the same STRICT_CODE_PROMPT as tool_based_agent.py.
"""

import os
import base64
import json
import time
from pathlib import Path
from typing import Dict, Any, List, Optional, Tuple, Callable
import re
import traceback

from app.ai.multi_model_client import (
    openrouter_chat,
    build_vision_message,
    get_default_model,
    encode_image,
)
from app.ai.model_router import route_chat

from fastapi import HTTPException


def call_with_retry(func, max_retries=3, base_delay=2):
    """Call a function with exponential backoff retry for rate limits."""
    last_error = None

    for attempt in range(max_retries + 1):
        try:
            return func()
        except HTTPException:
            # Entitlement/availability errors (402 paywall, 503 free chain
            # exhausted) already encode their own retry semantics — re-raise.
            raise
        except Exception as e:
            last_error = e
            error_str = str(e).lower()

            is_rate_limit = any(term in error_str for term in [
                'rate_limit', 'rate limit', 'too many requests',
                '429', 'quota', 'tokens per min'
            ])

            if is_rate_limit and attempt < max_retries:
                delay = base_delay * (2 ** attempt)
                print(f"[SCADGenerator] Rate limit hit, waiting {delay}s before retry {attempt + 1}/{max_retries}...")
                time.sleep(delay)
                continue

            is_retryable = any(term in error_str for term in [
                'timeout', 'connection', 'server error', '500', '502', '503', '504'
            ])

            if is_retryable and attempt < max_retries:
                delay = base_delay * (2 ** attempt)
                print(f"[SCADGenerator] Retryable error, waiting {delay}s before retry {attempt + 1}/{max_retries}...")
                time.sleep(delay)
                continue

            # All retries exhausted — log the error
            try:
                from app.services.error_service import log_llm_error, log_llm_timeout
                if is_rate_limit or any(t in error_str for t in ['timeout', '504', '408']):
                    log_llm_timeout(message=str(e), model="unknown", source="scad_generator.call_with_retry")
                else:
                    log_llm_error(message=str(e), model="unknown", source="scad_generator.call_with_retry")
            except Exception:
                pass

            raise

    raise last_error


def extract_scad_code(response_text: str) -> str:
    """
    Extract OpenSCAD code from LLM response.
    EXACT copy of NeoCad's extractOpenSCADCodeFromText logic.
    Also applies post-processing fixes for common issues.
    """
    if not response_text:
        return ""

    text = response_text.strip()
    extracted_code = ""

    # First try to extract from markdown code blocks
    # Match ```openscad ... ``` or ``` ... ``` containing OpenSCAD-like code
    code_block_pattern = r"```(?:openscad|scad)?\s*\n?([\s\S]*?)\n?```"
    matches = re.findall(code_block_pattern, text)

    if matches:
        best_code = ""
        best_score = 0
        for match in matches:
            code = match.strip()
            score = score_openscad_code(code)
            if score > best_score:
                best_score = score
                best_code = code

        # If we found code in a code block with a good score, use it
        if best_code and best_score >= 3:
            extracted_code = best_code

    # If no code blocks, check if the entire text looks like OpenSCAD code
    # This handles cases where the model outputs raw code without markdown
    if not extracted_code:
        raw_score = score_openscad_code(text)
        if raw_score >= 5:  # Higher threshold for raw text
            extracted_code = text
        elif raw_score >= 1:
            # Last resort: return as-is if it has any code indicators
            extracted_code = text
        else:
            extracted_code = text

    # Sanitize LLM artifacts (stray markdown, commentary, backticks)
    extracted_code = sanitize_scad_code(extracted_code)

    # Apply post-processing fixes for common OpenSCAD issues
    extracted_code = fix_2d_3d_mixing(extracted_code)

    return extracted_code


def score_openscad_code(code: str) -> int:
    """Score how likely text is to be OpenSCAD code."""
    if not code or len(code) < 3:
        return 0

    score = 0
    patterns = [
        (r"\b(cube|sphere|cylinder|polyhedron)\s*\(", 2),
        (r"\b(union|difference|intersection)\s*\(\s*\)", 2),
        (r"\b(translate|rotate|scale|mirror)\s*\(", 1),
        (r"\b(linear_extrude|rotate_extrude)\s*\(", 2),
        (r"\b(module|function)\s+\w+\s*\(", 2),
        (r"\$fn\s*=", 2),
        (r"\bfor\s*\(\s*\w+\s*=\s*\[", 1),
        (r";\s*$", 0.5),
    ]

    for pattern, weight in patterns:
        matches = re.findall(pattern, code, re.IGNORECASE | re.MULTILINE)
        score += min(len(matches) * weight, 5)

    var_decl = re.findall(r"^\s*\w+\s*=\s*[^;]+;", code, re.MULTILINE)
    score += min(len(var_decl), 3)

    return int(score)


def validate_openscad_structure(code: str) -> List[str]:
    """
    Validate OpenSCAD code structure and return list of warnings.
    This is used for debugging and doesn't block execution.
    """
    warnings = []

    # Check for nested linear_extrude
    nested_pattern = r'linear_extrude\s*\([^)]*\)\s*\{?\s*linear_extrude'
    if re.search(nested_pattern, code):
        warnings.append("NESTED_LINEAR_EXTRUDE: linear_extrude inside another linear_extrude")

    # Check for 2D shapes in boolean with 3D shapes without extrusion
    # This is a simplified check
    bool_blocks = re.findall(r'(difference|union|intersection)\s*\(\s*\)\s*\{([^{}]+(?:\{[^{}]*\}[^{}]*)*)\}', code, re.DOTALL)
    for op, block in bool_blocks:
        has_2d = bool(re.search(r'\b(square|circle|polygon)\s*\(', block))
        has_3d = bool(re.search(r'\b(cube|cylinder|sphere)\s*\(', block))
        has_extrude = bool(re.search(r'\blinear_extrude\s*\(', block))

        if has_2d and has_3d and not has_extrude:
            warnings.append(f"2D_3D_MIXING: {op}() block mixes 2D and 3D shapes without extrusion")

    # Check for zero-dimension risk with offset
    offset_patterns = re.findall(r'offset\s*\(\s*r\s*=\s*([^)]+)\)\s*(?:\{?\s*)?square\s*\(\s*\[([^\]]+)\]', code)
    for radius_expr, dims_expr in offset_patterns:
        # Check if the dimensions might be too small for the radius
        if '-' in dims_expr and 'max(' not in dims_expr:
            warnings.append(f"ZERO_DIM_RISK: offset(r={radius_expr}) on square with subtraction may cause zero dimensions")

    return warnings


def fix_2d_3d_mixing(code: str) -> str:
    """
    Fix OpenSCAD code that incorrectly mixes 2D and 3D operations.

    Common issues:
    - Using offset() + square() directly in difference() with cylinder()
    - Using 2D shapes without linear_extrude() in boolean operations with 3D shapes

    Returns the fixed code.
    """
    if not code:
        return code

    # Check if there's a potential 2D/3D mixing issue
    has_offset = bool(re.search(r'\boffset\s*\(', code))
    has_square_without_extrude = bool(re.search(r'\bsquare\s*\(', code))
    has_3d_ops = bool(re.search(r'\bcylinder\s*\(', code) or
                      re.search(r'\bcube\s*\(', code) or
                      re.search(r'\bsphere\s*\(', code))
    has_difference = bool(re.search(r'\bdifference\s*\(\s*\)', code))

    # If we have both 2D and 3D ops in a difference block, we need to fix it
    if not ((has_offset or has_square_without_extrude) and has_3d_ops and has_difference):
        return code

    # Check if all 2D ops are already wrapped in linear_extrude
    # Count square() occurrences and linear_extrude() occurrences
    square_count = len(re.findall(r'\bsquare\s*\(', code))
    extrude_count = len(re.findall(r'\blinear_extrude\s*\(', code))

    # If all squares have an extrusion, we're good
    if extrude_count >= square_count and not has_offset:
        return code

    print("[SCADGenerator] Detected 2D/3D mixing issue, attempting to fix...")

    # First, look for thickness/depth variable
    thickness_match = re.search(r'(?:thickness|depth|height)\s*=\s*([\d.]+)', code)
    thickness = thickness_match.group(1) if thickness_match else "5"

    fixed_code = code

    # Pattern 1: offset with braces containing square
    # offset(r=corner_radius) { square([...], center=true); }
    matches = list(re.finditer(r'(offset\s*\([^)]+\)\s*\{\s*square\s*\([^)]+\)[^}]*\})', fixed_code))
    for match in reversed(matches):  # Process in reverse to maintain positions
        start = match.start()
        preceding = fixed_code[max(0, start-30):start]
        if 'linear_extrude' not in preceding:
            block = match.group(1)
            fixed_code = fixed_code[:start] + f"linear_extrude(height={thickness})\n        {block}" + fixed_code[match.end():]

    # Pattern 2: standalone square (not inside offset, not already extruded)
    # translate([...]) square([...]);
    matches = list(re.finditer(r'((?:translate\s*\([^)]+\)\s*\n?\s*)?square\s*\([^)]+\)\s*;)', fixed_code))
    for match in reversed(matches):
        start = match.start()
        preceding = fixed_code[max(0, start-50):start]
        # Skip if already has linear_extrude before it OR if it's inside an offset block
        if 'linear_extrude' not in preceding and 'offset' not in preceding:
            line = match.group(1)
            fixed_code = fixed_code[:start] + f"linear_extrude(height={thickness})\n        {line}" + fixed_code[match.end():]

    # Pattern 3: standalone offset followed by square (no braces, on same or next line)
    matches = list(re.finditer(r'(offset\s*\([^)]+\)\s*\n?\s*square\s*\([^)]+\)\s*;)', fixed_code))
    for match in reversed(matches):
        start = match.start()
        preceding = fixed_code[max(0, start-30):start]
        if 'linear_extrude' not in preceding:
            line = match.group(1)
            fixed_code = fixed_code[:start] + f"linear_extrude(height={thickness})\n        {line}" + fixed_code[match.end():]

    # Pattern 4: NESTED linear_extrude - strict removal
    # Matches: linear_extrude(...) ... linear_extrude(...)
    # We remove the INNER linear_extrude call but keep its content
    
    # Check for direct nesting: linear_extrude(h=...) linear_extrude(h=...)
    nested_matches = list(re.finditer(r'(linear_extrude\s*\([^)]+\)\s*)\s*(linear_extrude\s*\([^)]+\)\s*)', fixed_code))
    for match in reversed(nested_matches):
        # Remove the second (inner) linear_extrude, keep the first one
        start_inner = match.start(2)
        end_inner = match.end(2)
        
        # Replace the inner call with just whitespace (effectively removing it)
        # But we must be careful: if the inner extrude wraps a block {}, we just remove the line.
        # If it wraps a single statement, we just remove the line.
        # Simple string replacement for the function call part
        fixed_code = fixed_code[:start_inner] + fixed_code[end_inner:]
        print("[SCADGenerator] Removed nested linear_extrude")

    # Pattern 6: offset() wrapping linear_extrude() - STRICT REMOVAL
    # Fixes "Ignoring 3D child object for 2D operation"
    # Matches: offset(...) linear_extrude(...) or offset(...) { linear_extrude(...)
    # We remove the linear_extrude call but keep its content
    
    matches = list(re.finditer(r'(offset\s*\([^)]+\)\s*(?:\{\s*)?)\s*(linear_extrude\s*\([^)]+\)\s*)', fixed_code))
    for match in reversed(matches):
        start_extrude = match.start(2)
        end_extrude = match.end(2)
        fixed_code = fixed_code[:start_extrude] + fixed_code[end_extrude:]
        print("[SCADGenerator] Removed linear_extrude inside offset")

    # Pattern 5: ZERO DIMENSION SAFETY - CRITICAL
    # Fixes "Current top level object is empty" when width = 2*radius
    # Matches: square([dim1, dim2], ...) or cube([dim1, dim2, dim3])
    # Strategy: Wrap dimensions in max(0.01, ...) to guarantee non-zero
    
    # Square: square([w, h]...)
    def fix_square_dims(match):
        full_match = match.group(0)
        dims_content = match.group(1) # w, h or w - 2*r, h
        
        # Don't touch if already has max(
        if "max(" in dims_content: return full_match
        
        # Split by comma first
        parts = []
        current_part = ""
        depth = 0
        for char in dims_content:
            if char == ',' and depth == 0:
                parts.append(current_part)
                current_part = ""
            else:
                if char in '[(': depth += 1
                if char in '])': depth -= 1
                current_part += char
        parts.append(current_part)
        
        new_parts = []
        for p in parts:
            p = p.strip()
            # Only wrap if it looks like a calculation (contains - or + or *)
            if any(op in p for op in ['-', '+', '*', '/']):
                new_parts.append(f"max(0.01, {p})")
            else:
                new_parts.append(p)
                
        return full_match.replace(dims_content, ", ".join(new_parts))

    fixed_code = re.sub(r'square\s*\(\s*\[([^\]]+)\]', fix_square_dims, fixed_code)
    
    if fixed_code != code:
        print("[SCADGenerator] Fixed 2D/3D mixing/geometry safety issues")

    return fixed_code


# =============================================================================
# NeoCad'S EXACT PROMPTS
# =============================================================================

# Use the same STRICT_CODE_PROMPT from tool_based_agent
from app.ai.tool_based_agent import STRICT_CODE_PROMPT, sanitize_scad_code


class SCADGenerator:
    """
    Generate OpenSCAD code from images/descriptions using AI.
    All calls go through OpenRouter for model flexibility.
    """

    def __init__(self, model: str = None, allow_paid: bool = True):
        self.model_key = model or get_default_model()
        self.allow_paid = allow_paid

    def generate_from_image(
        self,
        image_path: str,
        additional_context: str = "",
        dimensions: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """Generate OpenSCAD code from an engineering drawing image via OpenRouter."""
        try:
            user_text = "Create an OpenSCAD model from this engineering drawing with EXACT dimensions."
            if additional_context:
                user_text += f"\n\n{additional_context}"

            user_msg = build_vision_message(user_text, image_path)
            messages = [
                {"role": "system", "content": STRICT_CODE_PROMPT},
                user_msg,
            ]

            print(f"[SCADGenerator] Generating from image: {image_path} via OpenRouter ({self.model_key})")

            result, _served = call_with_retry(
                lambda: route_chat(
                    task_type="vision",
                    needs_tools=False,
                    needs_vision=True,
                    has_customer_files=True,  # uploaded image — privacy rule applies
                    requested_model=self.model_key,
                    allow_paid=self.allow_paid,
                    messages=messages,
                    max_tokens=16000,
                ),
                max_retries=3,
                base_delay=2,
            )

            raw_response = result["choices"][0]["message"]["content"]
            code = extract_scad_code(raw_response)
            parameters = self._extract_parameters(code)

            return {
                "code": code,
                "success": True,
                "error": None,
                "parameters": parameters,
            }

        except HTTPException:
            raise
        except Exception as e:
            print(f"[SCADGenerator] Error: {e}")
            traceback.print_exc()
            try:
                from app.services.error_service import log_generation_error
                log_generation_error(message=str(e), source="scad_generator.generate_from_image", model_used=self.model_key)
            except Exception:
                pass
            return {"code": "", "success": False, "error": str(e), "parameters": []}

    def refine_code(
        self,
        current_code: str,
        feedback: str,
        error_message: Optional[str] = None,
        conversation_history: Optional[List[Dict[str, str]]] = None,
        image_path: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Refine existing OpenSCAD code via OpenRouter. Matches NeoCad's conversation pattern."""
        try:
            messages = [{"role": "system", "content": STRICT_CODE_PROMPT}]

            if image_path and os.path.exists(image_path):
                messages.append(build_vision_message(
                    "Create an OpenSCAD model from this engineering drawing.",
                    image_path,
                ))
            messages.append({"role": "assistant", "content": current_code})

            correction = feedback
            if error_message:
                correction = f"{feedback}\n\nThe OpenSCAD code generated has failed to compile and has given the following error, fix any syntax, logic, parameter, library, or other issues: {error_message}"
            messages.append({"role": "user", "content": correction})

            _has_image = bool(image_path and os.path.exists(image_path))
            result, _served = call_with_retry(
                lambda: route_chat(
                    task_type="vision" if _has_image else "code_gen",
                    needs_tools=False,
                    needs_vision=_has_image,
                    has_customer_files=_has_image,  # uploaded image — privacy rule
                    requested_model=self.model_key,
                    allow_paid=self.allow_paid,
                    messages=messages,
                    max_tokens=16000,
                ),
                max_retries=3,
                base_delay=2,
            )

            raw_response = result["choices"][0]["message"]["content"]
            code = extract_scad_code(raw_response)

            if not code or score_openscad_code(code) < 3:
                code = current_code

            parameters = self._extract_parameters(code)
            return {
                "code": code,
                "success": True,
                "error": None,
                "parameters": parameters,
                "message": "I've updated the model.",
            }

        except HTTPException:
            raise
        except Exception as e:
            print(f"[SCADGenerator.refine_code] ERROR: {e}")
            traceback.print_exc()
            try:
                from app.services.error_service import log_generation_error
                log_generation_error(message=str(e), source="scad_generator.refine_code", model_used=self.model_key)
            except Exception:
                pass
            return {
                "code": current_code,
                "success": False,
                "error": str(e),
                "parameters": [],
                "message": f"Error: {str(e)}",
            }

    def generate_from_description(
        self,
        description: str,
        dimensions: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Generate OpenSCAD code from text description via OpenRouter."""
        try:
            user_message = description
            if dimensions:
                user_message += f"\n\nUse these dimensions: {json.dumps(dimensions)}"

            messages = [
                {"role": "system", "content": STRICT_CODE_PROMPT},
                {"role": "user", "content": user_message},
            ]

            result, _served = route_chat(
                task_type="code_gen",
                needs_tools=False,
                needs_vision=False,
                has_customer_files=False,
                requested_model=self.model_key,
                allow_paid=self.allow_paid,
                messages=messages,
                max_tokens=16000,
            )
            raw_response = result["choices"][0]["message"]["content"]
            code = extract_scad_code(raw_response)
            parameters = self._extract_parameters(code)

            return {"code": code, "success": True, "error": None, "parameters": parameters}

        except HTTPException:
            raise
        except Exception as e:
            try:
                from app.services.error_service import log_generation_error
                log_generation_error(message=str(e), source="scad_generator.generate_from_description", model_used=self.model_key)
            except Exception:
                pass
            return {"code": "", "success": False, "error": str(e), "parameters": []}

    def _extract_parameters(self, code: str) -> List[Dict[str, Any]]:
        """
        Extract parameters from OpenSCAD code.
        Direct port of NeoCad's parseParameter.ts logic.
        """
        parameters = {}
        
        # Limit script to upper part (before module/function definitions)
        # script = script.split(/^(module |function )/m)[0];
        split_match = re.search(r"^(module |function )", code, re.MULTILINE)
        if split_match:
            script_header = code[:split_match.start()]
        else:
            script_header = code

        # Regex for parameters: name = value; // comment
        # const parameterRegex = /^([a-z0-9A-Z_$]+)\s*=\s*([^;]+);[\t\f\cK ]*(\/\/[^\n]*)?/gm;
        param_pattern = re.compile(r"^([a-zA-Z0-9_$]+)\s*=\s*([^;]+);[ \t\f\v]*((?://[^\n]*)?)", re.MULTILINE)
        
        # Regex for groups: /* [Group Name] */
        # const groupRegex = /^\/\*\s*\[([^\]]+)\]\s*\*\//gm;
        group_pattern = re.compile(r"^\/\*\s*\[([^\]]+)\]\s*\*\/", re.MULTILINE)

        # Find groups
        group_sections = []
        last_pos = 0
        current_group = ""
        
        for match in group_pattern.finditer(script_header):
            # content before this group belongs to previous group
            group_sections.append({
                "group": current_group,
                "code": script_header[last_pos:match.start()]
            })
            current_group = match.group(1).strip()
            last_pos = match.end()
            
        # Add remaining content
        group_sections.append({
            "group": current_group,
            "code": script_header[last_pos:]
        })

        # Process each section
        for section in group_sections:
            group_name = section["group"]
            section_code = section["code"]
            
            for match in param_pattern.finditer(section_code):
                name = match.group(1)
                value_str = match.group(2).strip()
                raw_comment = match.group(3)
                
                # Convert type
                type_info = self._convert_type(value_str)
                if not type_info:
                    continue
                    
                # Skip invalid values (vars, expressions, multi-line strings)
                if (value_str not in ['true', 'false'] and 
                    (re.match(r"^[a-zA-Z_]", value_str) or '\n' in value_str)):
                     # Check if it's a number (handled by convert_type) or string literal
                     if type_info['type'] not in ['number', 'string', 'boolean', 'string[]', 'number[]', 'boolean[]']:
                         continue

                # Parse comment for range/options
                description = None
                options = []
                param_range = {}
                
                if raw_comment:
                    comment_content = re.sub(r"^//\s*", "", raw_comment).strip()
                    cleaned = re.sub(r"^\[+|\]+$", "", comment_content)
                    
                    # Number check
                    try:
                        val = float(comment_content)
                        if type_info['type'] == 'string':
                            param_range = {'max': val}
                        else:
                            param_range = {'step': val}
                    except ValueError:
                        # Options: [a, b, c]
                        if comment_content.startswith('[') and ',' in cleaned:
                            opts = [opt.strip() for opt in cleaned.split(',')]
                            for opt in opts:
                                parts = opt.split(':')
                                opt_val = parts[0].strip()
                                opt_label = parts[1].strip() if len(parts) > 1 else None
                                
                                if type_info['type'] == 'number':
                                    try:
                                        opt_val = float(opt_val)
                                    except:
                                        pass
                                
                                options.append({"value": opt_val, "label": opt_label})
                                
                        # Range: [min:max] or [min:step:max]
                        elif ':' in cleaned:
                            parts = [p.strip() for p in cleaned.split(':')]
                            # Filter empty strings
                            parts = [p for p in parts if p]
                            
                            try:
                                if len(parts) >= 1: param_range['min'] = float(parts[0])
                                if len(parts) == 2: param_range['max'] = float(parts[1])
                                if len(parts) == 3: 
                                    param_range['step'] = float(parts[1])
                                    param_range['max'] = float(parts[2])
                            except:
                                pass

                # Find description (comment above)
                # Find the line immediately preceding this match in the full code (or section)
                # Using simple split/reverse approach as in TS
                match_start = match.start()
                text_before = section_code[:match_start]
                if text_before.endswith('\n'):
                    text_before = text_before[:-1]
                
                lines_before = text_before.split('\n')
                if lines_before:
                    last_line = lines_before[-1].strip()
                    if last_line.startswith('//'):
                        description = re.sub(r"^///*\s*", "", last_line)
                        if not description: description = None

                display_name = name.replace('_', ' ').title()
                if name == '$fn': display_name = 'Resolution'

                # NeoCad-style: Infer reasonable defaults when no range specified
                inferred_range = param_range.copy()
                if type_info['type'] == 'number' and not inferred_range.get('min'):
                    value = type_info['value']
                    if isinstance(value, (int, float)):
                        # Infer sensible defaults based on value and parameter name
                        if name == '$fn' or 'resolution' in name.lower() or 'fn' in name.lower():
                            inferred_range = {'min': 8, 'max': 128, 'step': 4}
                        elif 'angle' in name.lower() or 'rotation' in name.lower():
                            inferred_range = {'min': 0, 'max': 360, 'step': 1}
                        elif 'thickness' in name.lower() or 'wall' in name.lower():
                            inferred_range = {'min': 0.5, 'max': max(value * 3, 20), 'step': 0.5}
                        elif 'radius' in name.lower() or 'fillet' in name.lower() or 'chamfer' in name.lower():
                            inferred_range = {'min': 0, 'max': max(value * 3, 30), 'step': 0.5}
                        elif 'diameter' in name.lower() or 'hole' in name.lower():
                            inferred_range = {'min': 1, 'max': max(value * 3, 50), 'step': 0.5}
                        elif 'count' in name.lower() or 'num' in name.lower():
                            inferred_range = {'min': 1, 'max': max(value * 2, 20), 'step': 1}
                        elif value > 0:
                            # General dimension: allow 10% to 300% of current value
                            min_val = max(value * 0.1, 1)
                            max_val = value * 3
                            step = 1 if value >= 10 else 0.5
                            inferred_range = {'min': round(min_val, 1), 'max': round(max_val, 1), 'step': step}
                        else:
                            inferred_range = {'min': -100, 'max': 100, 'step': 1}

                parameters[name] = {
                    "name": name,
                    "displayName": display_name,
                    "description": description,
                    "group": group_name,
                    "type": type_info['type'],
                    "value": type_info['value'],
                    "defaultValue": type_info['value'],
                    "range": inferred_range,
                    "options": options
                }

        return list(parameters.values())

    def _convert_type(self, raw_value: str) -> Optional[Dict[str, Any]]:
        """Direct port of convertType from parseParameter.ts"""
        # Number
        if re.match(r"^-?\d+(\.\d+)?$", raw_value):
            return {"value": float(raw_value), "type": "number"}
        
        # Boolean
        if raw_value == 'true': return {"value": True, "type": "boolean"}
        if raw_value == 'false': return {"value": False, "type": "boolean"}
        
        # String
        if re.match(r'^".*"$', raw_value):
            return {"value": raw_value[1:-1], "type": "string"}
            
        # Array
        if raw_value.startswith('[') and raw_value.endswith(']'):
            content = raw_value[1:-1]
            items = [item.strip() for item in content.split(',')]
            
            if not items or items == ['']: return None # Empty or complex
            
            # Check types
            is_num = all(re.match(r"^-?\d+(\.\d+)?$", item) for item in items)
            if is_num:
                return {"value": [float(i) for i in items], "type": "number[]"}
                
            is_str = all(re.match(r'^".*"$', item) for item in items)
            if is_str:
                return {"value": [i[1:-1] for i in items], "type": "string[]"}
                
            is_bool = all(item in ['true', 'false'] for item in items)
            if is_bool:
                return {"value": [i == 'true' for i in items], "type": "boolean[]"}
                
        return None

    def _parse_range_from_comment(self, comment: str, default_value: Any) -> Optional[Dict[str, float]]:
        """Parse range hint from comment."""
        match = re.search(r"\[(-?[\d.]+):(-?[\d.]+):(-?[\d.]+)\]", comment)
        if match:
            return {
                "min": float(match.group(1)),
                "step": float(match.group(2)),
                "max": float(match.group(3))
            }

        match = re.search(r"\[(-?[\d.]+):(-?[\d.]+)\]", comment)
        if match:
            min_val = float(match.group(1))
            max_val = float(match.group(2))
            range_size = max_val - min_val
            if range_size <= 1:
                step = 0.1
            elif range_size <= 10:
                step = 0.5
            elif range_size <= 100:
                step = 1
            else:
                step = 5
            return {"min": min_val, "max": max_val, "step": step}

        if isinstance(default_value, (int, float)):
            return self._calculate_auto_range(default_value)

        return None

    def _calculate_auto_range(self, value: float) -> Dict[str, float]:
        """Calculate sensible range from default value."""
        if value == 0:
            return {"min": -10, "max": 10, "step": 1}

        abs_val = abs(value)

        if abs_val >= 100:
            min_val = 0
            max_val = round(abs_val * 2, -1)
            step = 5
        elif abs_val >= 10:
            min_val = 0
            max_val = round(abs_val * 2)
            step = 1
        elif abs_val >= 1:
            min_val = 0
            max_val = round(abs_val * 3, 1)
            step = 0.5
        else:
            min_val = 0
            max_val = round(abs_val * 5, 2)
            step = 0.1

        if value < 0:
            min_val, max_val = -max_val, -min_val

        return {"min": min_val, "max": max_val, "step": step}

    def _create_display_name(self, name: str) -> str:
        """Convert variable_name to Display Name."""
        words = name.replace("_", " ").split()
        return " ".join(word.capitalize() for word in words)

    def _parse_value(self, value_str: str) -> Tuple[Any, str]:
        """Parse a value string and determine its type."""
        value_str = value_str.strip()

        if value_str.lower() in ("true", "false"):
            return value_str.lower() == "true", "boolean"

        try:
            if "." in value_str:
                return float(value_str), "number"
            else:
                return int(value_str), "number"
        except ValueError:
            pass

        if value_str.startswith('"') and value_str.endswith('"'):
            return value_str[1:-1], "string"

        if value_str.startswith("[") and value_str.endswith("]"):
            return value_str, "array"

        return value_str, "expression"


# Convenience functions

def generate_scad_from_drawing(
    image_path: str,
    model: str = None,
    dimensions: Optional[Dict] = None,
) -> Dict[str, Any]:
    """Generate OpenSCAD code from an engineering drawing."""
    generator = SCADGenerator(model=model)
    return generator.generate_from_image(image_path, dimensions=dimensions)


def generate_scad_from_text(
    description: str,
    model: str = None,
    dimensions: Optional[Dict] = None,
    allow_paid: bool = True,
) -> Dict[str, Any]:
    """Generate OpenSCAD code from text description."""
    generator = SCADGenerator(model=model, allow_paid=allow_paid)
    return generator.generate_from_description(description, dimensions)
