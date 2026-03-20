import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:forgecadneo/theme/app_theme.dart';
import 'package:forgecadneo/services/api_client.dart';

enum WorkflowMode { prompt, drawing }
enum GenerationStatus { idle, uploading, processing, completed, error }

class WorkflowScreen extends ConsumerStatefulWidget {
  const WorkflowScreen({super.key});

  @override
  ConsumerState<WorkflowScreen> createState() => _WorkflowScreenState();
}

class _WorkflowScreenState extends ConsumerState<WorkflowScreen> {
  WorkflowMode _mode = WorkflowMode.prompt;
  GenerationStatus _status = GenerationStatus.idle;
  final _promptController = TextEditingController();
  File? _selectedImage;
  String? _errorMessage;
  String? _generatedCode;
  String? _stlUrl;

  @override
  void dispose() {
    _promptController.dispose();
    super.dispose();
  }

  Future<void> _pickImage() async {
    final picker = ImagePicker();
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      backgroundColor: AppColors.bgCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: AppColors.borderStrong,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              const SizedBox(height: 20),
              const Text(
                'Select Drawing',
                style: TextStyle(
                  fontFamily: AppFonts.heading,
                  fontSize: 18,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 20),
              ListTile(
                leading: const Icon(Icons.camera_alt_outlined, color: AppColors.accent),
                title: const Text('Take Photo'),
                subtitle: const Text('Capture an engineering drawing'),
                onTap: () => Navigator.pop(context, ImageSource.camera),
              ),
              ListTile(
                leading: const Icon(Icons.photo_library_outlined, color: AppColors.accent),
                title: const Text('Choose from Gallery'),
                subtitle: const Text('Select an existing image'),
                onTap: () => Navigator.pop(context, ImageSource.gallery),
              ),
            ],
          ),
        ),
      ),
    );

    if (source == null) return;

    final image = await picker.pickImage(source: source, maxWidth: 2048);
    if (image != null) {
      setState(() {
        _selectedImage = File(image.path);
        _mode = WorkflowMode.drawing;
      });
    }
  }

  Future<void> _generate() async {
    if (_mode == WorkflowMode.prompt && _promptController.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please enter a description')),
      );
      return;
    }

    setState(() {
      _status = GenerationStatus.processing;
      _errorMessage = null;
    });

    try {
      final api = ApiClient();

      if (_mode == WorkflowMode.prompt) {
        final response = await api.dio.post(
          '/api/correct-flow/generate',
          data: {'prompt': _promptController.text.trim()},
        );

        if (response.statusCode == 200) {
          setState(() {
            _generatedCode = response.data['scad_code'];
            _stlUrl = response.data['stl_url'];
            _status = GenerationStatus.completed;
          });
        }
      } else if (_selectedImage != null) {
        // Upload drawing first
        setState(() => _status = GenerationStatus.uploading);

        final formData = FormData.fromMap({
          'file': await MultipartFile.fromFile(_selectedImage!.path),
        });

        final uploadResponse = await api.dio.post(
          '/api/correct-flow/upload-drawing',
          data: formData,
        );

        if (uploadResponse.statusCode == 200) {
          setState(() => _status = GenerationStatus.processing);

          final sessionId = uploadResponse.data['session_id'];
          final generateResponse = await api.dio.post(
            '/api/correct-flow/process/$sessionId',
          );

          if (generateResponse.statusCode == 200) {
            setState(() {
              _generatedCode = generateResponse.data['scad_code'];
              _stlUrl = generateResponse.data['stl_url'];
              _status = GenerationStatus.completed;
            });
          }
        }
      }
    } catch (e) {
      setState(() {
        _status = GenerationStatus.error;
        _errorMessage = 'Generation failed. Please try again.';
      });
    }
  }

  void _reset() {
    setState(() {
      _status = GenerationStatus.idle;
      _selectedImage = null;
      _promptController.clear();
      _generatedCode = null;
      _stlUrl = null;
      _errorMessage = null;
      _mode = WorkflowMode.prompt;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Create Model'),
        actions: [
          if (_status != GenerationStatus.idle)
            IconButton(
              icon: const Icon(Icons.refresh),
              onPressed: _reset,
            ),
        ],
      ),
      body: SafeArea(
        child: _status == GenerationStatus.idle
            ? _buildInputView()
            : _status == GenerationStatus.completed
                ? _buildResultView()
                : _buildProcessingView(),
      ),
    );
  }

  Widget _buildInputView() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Mode selector
          Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(
              color: AppColors.bgCard,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppColors.borderSubtle),
            ),
            child: Row(
              children: [
                Expanded(
                  child: GestureDetector(
                    onTap: () => setState(() => _mode = WorkflowMode.prompt),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      decoration: BoxDecoration(
                        color: _mode == WorkflowMode.prompt
                            ? AppColors.accent
                            : Colors.transparent,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        'Text Prompt',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontFamily: AppFonts.body,
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: _mode == WorkflowMode.prompt
                              ? AppColors.bgRoot
                              : AppColors.textSecondary,
                        ),
                      ),
                    ),
                  ),
                ),
                Expanded(
                  child: GestureDetector(
                    onTap: () => setState(() => _mode = WorkflowMode.drawing),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      decoration: BoxDecoration(
                        color: _mode == WorkflowMode.drawing
                            ? AppColors.accent
                            : Colors.transparent,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        'Upload Drawing',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontFamily: AppFonts.body,
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: _mode == WorkflowMode.drawing
                              ? AppColors.bgRoot
                              : AppColors.textSecondary,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),

          if (_mode == WorkflowMode.prompt) ...[
            // Text prompt input
            const Text(
              'Describe your 3D model',
              style: TextStyle(
                fontFamily: AppFonts.heading,
                fontSize: 18,
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'Be specific about dimensions, features, and materials.',
              style: TextStyle(
                color: AppColors.textSecondary,
                fontSize: 13,
              ),
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _promptController,
              maxLines: 6,
              style: const TextStyle(
                fontFamily: AppFonts.body,
                fontSize: 15,
                color: AppColors.textPrimary,
              ),
              decoration: InputDecoration(
                hintText: 'e.g., "L-bracket with 40mm x 25mm base, 3mm thickness, M8 mounting hole in center"',
                hintStyle: TextStyle(
                  color: AppColors.textMuted,
                  fontSize: 14,
                ),
              ),
            ),
            const SizedBox(height: 16),

            // Example prompts
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                _ExampleChip(
                  label: 'Bracket',
                  onTap: () => _promptController.text =
                      'L-shaped mounting bracket, 40mm x 25mm base, 3mm thick, with M8 hole',
                ),
                _ExampleChip(
                  label: 'Gear',
                  onTap: () => _promptController.text =
                      'Spur gear with 20 teeth, module 2, 10mm bore, 8mm thick',
                ),
                _ExampleChip(
                  label: 'Enclosure',
                  onTap: () => _promptController.text =
                      'Electronics enclosure box, 80x60x30mm, 2mm wall, snap-fit lid',
                ),
              ],
            ),
          ] else ...[
            // Drawing upload
            const Text(
              'Upload engineering drawing',
              style: TextStyle(
                fontFamily: AppFonts.heading,
                fontSize: 18,
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'Take a photo or select an image of a 2D engineering drawing with dimensions.',
              style: TextStyle(
                color: AppColors.textSecondary,
                fontSize: 13,
              ),
            ),
            const SizedBox(height: 20),

            if (_selectedImage != null) ...[
              ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: Image.file(
                  _selectedImage!,
                  height: 240,
                  width: double.infinity,
                  fit: BoxFit.cover,
                ),
              ),
              const SizedBox(height: 12),
              TextButton.icon(
                onPressed: _pickImage,
                icon: const Icon(Icons.swap_horiz, size: 18),
                label: const Text('Change Image'),
              ),
            ] else ...[
              GestureDetector(
                onTap: _pickImage,
                child: Container(
                  height: 200,
                  decoration: BoxDecoration(
                    color: AppColors.bgCard,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(
                      color: AppColors.borderDefault,
                      style: BorderStyle.solid,
                    ),
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        Icons.cloud_upload_outlined,
                        color: AppColors.accent,
                        size: 40,
                      ),
                      const SizedBox(height: 12),
                      const Text(
                        'Tap to upload drawing',
                        style: TextStyle(
                          fontFamily: AppFonts.body,
                          fontSize: 15,
                          fontWeight: FontWeight.w500,
                          color: AppColors.textPrimary,
                        ),
                      ),
                      const SizedBox(height: 4),
                      const Text(
                        'JPEG, PNG up to 10MB',
                        style: TextStyle(
                          color: AppColors.textMuted,
                          fontSize: 12,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ],
          const SizedBox(height: 32),

          // Generate button
          ElevatedButton.icon(
            onPressed: _generate,
            icon: const Icon(Icons.auto_awesome, size: 18),
            label: const Text('Generate 3D Model'),
            style: ElevatedButton.styleFrom(
              padding: const EdgeInsets.symmetric(vertical: 16),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildProcessingView() {
    final statusText = _status == GenerationStatus.uploading
        ? 'Uploading drawing...'
        : 'AI is generating your model...';

    return Center(
      child: Padding(
        padding: const EdgeInsets.all(40),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(
              width: 56,
              height: 56,
              child: CircularProgressIndicator(
                color: AppColors.accent,
                strokeWidth: 3,
              ),
            ),
            const SizedBox(height: 24),
            Text(
              statusText,
              style: const TextStyle(
                fontFamily: AppFonts.heading,
                fontSize: 18,
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'This usually takes 15-30 seconds.\nMultiple AI models are competing for the best result.',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: AppColors.textSecondary,
                fontSize: 14,
              ),
            ),
            if (_errorMessage != null) ...[
              const SizedBox(height: 24),
              Text(
                _errorMessage!,
                style: const TextStyle(color: AppColors.error, fontSize: 14),
              ),
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: _reset,
                child: const Text('Try Again'),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildResultView() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Success banner
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: AppColors.success.withOpacity(0.1),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.success.withOpacity(0.3)),
            ),
            child: Row(
              children: [
                const Icon(Icons.check_circle, color: AppColors.success, size: 24),
                const SizedBox(width: 12),
                const Expanded(
                  child: Text(
                    'Model generated successfully!',
                    style: TextStyle(
                      fontFamily: AppFonts.heading,
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: AppColors.success,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),

          // 3D preview placeholder
          Container(
            height: 300,
            decoration: BoxDecoration(
              color: AppColors.bgCard,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.borderSubtle),
            ),
            child: const Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.view_in_ar, color: AppColors.accent, size: 48),
                  SizedBox(height: 12),
                  Text(
                    '3D Preview',
                    style: TextStyle(
                      fontFamily: AppFonts.heading,
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  SizedBox(height: 4),
                  Text(
                    'Open in Viewer for full 3D interaction',
                    style: TextStyle(
                      color: AppColors.textMuted,
                      fontSize: 13,
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 20),

          // Generated code preview
          if (_generatedCode != null) ...[
            const Text(
              'Generated OpenSCAD Code',
              style: TextStyle(
                fontFamily: AppFonts.heading,
                fontSize: 16,
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.bgElevated,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.borderSubtle),
              ),
              child: Text(
                _generatedCode!.length > 500
                    ? '${_generatedCode!.substring(0, 500)}...'
                    : _generatedCode!,
                style: const TextStyle(
                  fontFamily: AppFonts.mono,
                  fontSize: 12,
                  color: AppColors.accent,
                  height: 1.5,
                ),
              ),
            ),
          ],
          const SizedBox(height: 24),

          // Actions
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () {
                    // TODO: Download STL
                  },
                  icon: const Icon(Icons.download, size: 18),
                  label: const Text('Export STL'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: ElevatedButton.icon(
                  onPressed: _reset,
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('New Model'),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _ExampleChip extends StatelessWidget {
  final String label;
  final VoidCallback onTap;

  const _ExampleChip({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: AppColors.bgCard,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: AppColors.borderDefault),
        ),
        child: Text(
          label,
          style: const TextStyle(
            fontFamily: AppFonts.mono,
            fontSize: 12,
            color: AppColors.textSecondary,
          ),
        ),
      ),
    );
  }
}
