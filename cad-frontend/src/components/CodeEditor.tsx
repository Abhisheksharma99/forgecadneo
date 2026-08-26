/**
 * CodeEditor — Custom OpenSCAD code editor with syntax highlighting.
 * Textarea-overlay technique: transparent textarea over highlighted <pre>.
 * No external editor dependencies.
 */
import { useRef, useEffect, useCallback, useMemo } from 'react';
import { Play } from 'lucide-react';

interface CodeEditorProps {
  code: string;
  onCodeChange: (code: string) => void;
  onCompile: (code: string) => void;
  error?: { message: string; line?: number };
  readOnly?: boolean;
}

// OpenSCAD tokenizer — regex-based per line
interface Token {
  text: string;
  type: 'comment' | 'string' | 'number' | 'keyword' | 'shape' | 'boolean_op' | 'transform' | 'math' | 'plain';
}

const TOKEN_COLORS: Record<Token['type'], string> = {
  comment:    'var(--text-subtle)',
  string:     'var(--success)',
  number:     'var(--syntax-number)',
  keyword:    'var(--secondary)',
  shape:      'var(--accent)',
  boolean_op: 'var(--error)',
  transform:  'var(--info)',
  math:       'var(--syntax-math)',
  plain:      'var(--text-secondary)',
};

const PATTERNS: Array<{ regex: RegExp; type: Token['type'] }> = [
  { regex: /\/\/.*$/, type: 'comment' },
  { regex: /\/\*[\s\S]*?\*\//, type: 'comment' },
  { regex: /"(?:[^"\\]|\\.)*"/, type: 'string' },
  { regex: /\b\d+\.?\d*\b/, type: 'number' },
  { regex: /\b(module|function|for|if|else|let|true|false|include|use|each)\b/, type: 'keyword' },
  { regex: /\b(cube|cylinder|sphere|circle|polygon|text|square|polyhedron)\b/, type: 'shape' },
  { regex: /\b(union|difference|intersection|hull|minkowski)\b/, type: 'boolean_op' },
  { regex: /\b(translate|rotate|scale|linear_extrude|rotate_extrude|mirror|resize|offset|projection|color)\b/, type: 'transform' },
  { regex: /\b(sin|cos|tan|asin|acos|atan|atan2|sqrt|pow|min|max|abs|ceil|floor|round|log|ln|exp|norm|cross|len|str|chr|concat|lookup|search)\b/, type: 'math' },
];

function tokenizeLine(line: string): Token[] {
  const tokens: Token[] = [];
  let remaining = line;

  while (remaining.length > 0) {
    let earliest: { match: RegExpExecArray; type: Token['type'] } | null = null;

    for (const { regex, type } of PATTERNS) {
      // Reset regex to search from start of remaining
      const r = new RegExp(regex.source, 'g');
      const m = r.exec(remaining);
      if (m && (!earliest || m.index < earliest.match.index)) {
        earliest = { match: m, type };
      }
    }

    if (earliest) {
      // Plain text before the match
      if (earliest.match.index > 0) {
        tokens.push({ text: remaining.slice(0, earliest.match.index), type: 'plain' });
      }
      tokens.push({ text: earliest.match[0], type: earliest.type });
      remaining = remaining.slice(earliest.match.index + earliest.match[0].length);
    } else {
      tokens.push({ text: remaining, type: 'plain' });
      break;
    }
  }

  return tokens;
}

export function CodeEditor({ code, onCodeChange, onCompile, error, readOnly = false }: CodeEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const compileTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lines = useMemo(() => code.split('\n'), [code]);

  // Debounced compile
  const handleChange = useCallback((newCode: string) => {
    onCodeChange(newCode);
    if (compileTimeoutRef.current) clearTimeout(compileTimeoutRef.current);
    compileTimeoutRef.current = setTimeout(() => {
      onCompile(newCode);
    }, 1500);
  }, [onCodeChange, onCompile]);

  // Cleanup timeout
  useEffect(() => {
    return () => {
      if (compileTimeoutRef.current) clearTimeout(compileTimeoutRef.current);
    };
  }, []);

  // Sync scroll between textarea and overlay/gutter
  const handleScroll = useCallback(() => {
    if (textareaRef.current && overlayRef.current) {
      overlayRef.current.scrollTop = textareaRef.current.scrollTop;
      overlayRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  }, []);

  // Handle tab and auto-indent
  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const textarea = textareaRef.current;
      if (!textarea) return;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const newCode = code.substring(0, start) + '  ' + code.substring(end);
      handleChange(newCode);
      // Restore cursor position
      requestAnimationFrame(() => {
        textarea.selectionStart = textarea.selectionEnd = start + 2;
      });
    } else if (e.key === 'Enter' && !readOnly) {
      e.preventDefault();
      const textarea = textareaRef.current;
      if (!textarea) return;
      const start = textarea.selectionStart;
      const currentLine = code.substring(0, start).split('\n').pop() || '';
      const indent = currentLine.match(/^\s*/)?.[0] || '';
      const addIndent = currentLine.trimEnd().endsWith('{') ? '  ' : '';
      const insertion = '\n' + indent + addIndent;
      const newCode = code.substring(0, start) + insertion + code.substring(textarea.selectionEnd);
      handleChange(newCode);
      requestAnimationFrame(() => {
        textarea.selectionStart = textarea.selectionEnd = start + insertion.length;
      });
    }
  }, [code, handleChange, readOnly]);

  // Tokenize all lines for overlay
  const tokenizedLines = useMemo(() => {
    return lines.map((line) => tokenizeLine(line));
  }, [lines]);

  return (
    <div className="flex-1 flex flex-col min-h-0 relative" style={{ fontFamily: 'var(--font-mono)' }}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--border-subtle)] flex-shrink-0">
        <span className="text-xs font-medium text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
          OpenSCAD Editor
        </span>
        {!readOnly && (
          <button
            onClick={() => onCompile(code)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--bg-root)] bg-[var(--success)] hover:brightness-110 rounded-lg transition-all"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            <Play className="w-3 h-3" />
            Run
          </button>
        )}
      </div>

      {/* Error banner */}
      {error && (
        <div className="px-4 py-2 bg-[var(--error)]/10 border-b border-[var(--error)]/20 flex-shrink-0">
          <p className="text-xs text-[var(--error)]" style={{ fontFamily: 'var(--font-mono)' }}>
            {error.line ? `Line ${error.line}: ` : ''}{error.message.slice(0, 200)}
          </p>
        </div>
      )}

      {/* Editor area */}
      <div className="flex-1 flex overflow-hidden relative min-h-0">
        {/* Gutter (line numbers) */}
        <div
          ref={gutterRef}
          className="w-10 flex-shrink-0 border-r border-[var(--border-subtle)] overflow-hidden select-none bg-[var(--bg-surface)]"
        >
          <div className="py-2">
            {lines.map((_, i) => (
              <div
                key={i}
                className={`px-2 text-right text-[10px] leading-[20px] ${
                  error?.line === i + 1
                    ? 'bg-[var(--error)]/15 text-[var(--error)]'
                    : 'text-[var(--text-subtle)]'
                }`}
              >
                {i + 1}
              </div>
            ))}
          </div>
        </div>

        {/* Code area (overlay + textarea) */}
        <div className="flex-1 relative overflow-hidden">
          {/* Highlighted overlay */}
          <pre
            ref={overlayRef}
            className="absolute inset-0 p-2 overflow-hidden pointer-events-none text-xs leading-[20px] whitespace-pre"
            aria-hidden="true"
          >
            {tokenizedLines.map((tokens, lineIdx) => (
              <div
                key={lineIdx}
                className={error?.line === lineIdx + 1 ? 'bg-[var(--error)]/8' : ''}
              >
                {tokens.length === 0 ? (
                  <span>{'\n'}</span>
                ) : (
                  tokens.map((token, ti) => (
                    <span key={ti} style={{ color: TOKEN_COLORS[token.type] }}>
                      {token.text}
                    </span>
                  ))
                )}
              </div>
            ))}
          </pre>

          {/* Actual textarea */}
          <textarea
            ref={textareaRef}
            value={code}
            onChange={(e) => handleChange(e.target.value)}
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
            readOnly={readOnly}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            className="absolute inset-0 w-full h-full p-2 bg-transparent text-transparent caret-[var(--accent)] text-xs leading-[20px] resize-none focus:outline-none whitespace-pre overflow-auto"
            style={{ caretColor: 'var(--accent)' }}
          />
        </div>
      </div>
    </div>
  );
}
