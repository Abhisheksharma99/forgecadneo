import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:file_picker/file_picker.dart';
import 'package:forgecadneo/theme/app_theme.dart';
import 'package:forgecadneo/services/api_client.dart';

class ViewerScreen extends ConsumerStatefulWidget {
  const ViewerScreen({super.key});

  @override
  ConsumerState<ViewerScreen> createState() => _ViewerScreenState();
}

class _ViewerScreenState extends ConsumerState<ViewerScreen> {
  File? _loadedFile;
  String? _fileName;
  bool _isLoading = false;
  bool _isUploading = false;
  String? _stlUrl;

  // Viewer controls
  bool _wireframe = false;
  bool _showAxes = true;
  double _zoom = 1.0;

  Future<void> _pickFile() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['stl', 'step', 'stp', 'iges', 'igs', 'obj'],
    );

    if (result != null && result.files.single.path != null) {
      setState(() {
        _loadedFile = File(result.files.single.path!);
        _fileName = result.files.single.name;
      });
      await _uploadFile();
    }
  }

  Future<void> _uploadFile() async {
    if (_loadedFile == null) return;

    setState(() => _isUploading = true);
    try {
      final api = ApiClient();
      final formData = FormData.fromMap({
        'file': await MultipartFile.fromFile(_loadedFile!.path),
      });

      final response = await api.dio.post(
        '/api/viewer/upload',
        data: formData,
      );

      if (response.statusCode == 200) {
        setState(() {
          _stlUrl = response.data['stl_url'];
          _isUploading = false;
        });
      }
    } catch (e) {
      setState(() => _isUploading = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Failed to upload file')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(_fileName ?? '3D Viewer'),
        actions: [
          if (_loadedFile != null)
            IconButton(
              icon: const Icon(Icons.share_outlined),
              onPressed: () {
                // TODO: Share functionality
              },
            ),
        ],
      ),
      body: _loadedFile == null ? _buildUploadView() : _buildViewerView(),
    );
  }

  Widget _buildUploadView() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 88,
              height: 88,
              decoration: BoxDecoration(
                color: AppColors.accentSubtle,
                borderRadius: BorderRadius.circular(24),
              ),
              child: const Icon(
                Icons.view_in_ar,
                color: AppColors.accent,
                size: 40,
              ),
            ),
            const SizedBox(height: 24),
            const Text(
              'Free 3D CAD Viewer',
              style: TextStyle(
                fontFamily: AppFonts.heading,
                fontSize: 22,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'Upload STL, STEP, or IGES files to view them in 3D directly on your iPhone.',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: AppColors.textSecondary,
                fontSize: 14,
                height: 1.5,
              ),
            ),
            const SizedBox(height: 32),
            ElevatedButton.icon(
              onPressed: _pickFile,
              icon: const Icon(Icons.upload_file, size: 20),
              label: const Text('Open CAD File'),
              style: ElevatedButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 16),
              ),
            ),
            const SizedBox(height: 24),

            // Supported formats
            Wrap(
              spacing: 8,
              runSpacing: 8,
              alignment: WrapAlignment.center,
              children: [
                _FormatChip(label: '.STL'),
                _FormatChip(label: '.STEP'),
                _FormatChip(label: '.IGES'),
                _FormatChip(label: '.OBJ'),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildViewerView() {
    return Column(
      children: [
        // 3D Viewport
        Expanded(
          child: Stack(
            children: [
              // 3D viewer placeholder - in production would use flutter_3d_controller
              Container(
                color: AppColors.bgRoot,
                child: Center(
                  child: _isUploading
                      ? const Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            CircularProgressIndicator(color: AppColors.accent),
                            SizedBox(height: 16),
                            Text(
                              'Processing model...',
                              style: TextStyle(color: AppColors.textSecondary),
                            ),
                          ],
                        )
                      : const Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.view_in_ar,
                              color: AppColors.accent,
                              size: 64,
                            ),
                            SizedBox(height: 16),
                            Text(
                              '3D Model Loaded',
                              style: TextStyle(
                                fontFamily: AppFonts.heading,
                                fontSize: 18,
                                fontWeight: FontWeight.w600,
                                color: AppColors.textPrimary,
                              ),
                            ),
                            SizedBox(height: 4),
                            Text(
                              'Pinch to zoom, drag to rotate',
                              style: TextStyle(
                                color: AppColors.textMuted,
                                fontSize: 13,
                              ),
                            ),
                          ],
                        ),
                ),
              ),

              // Viewport controls overlay
              Positioned(
                right: 12,
                bottom: 12,
                child: Column(
                  children: [
                    _ViewerControl(
                      icon: Icons.zoom_in,
                      onTap: () => setState(() => _zoom = (_zoom + 0.1).clamp(0.1, 5.0)),
                    ),
                    const SizedBox(height: 8),
                    _ViewerControl(
                      icon: Icons.zoom_out,
                      onTap: () => setState(() => _zoom = (_zoom - 0.1).clamp(0.1, 5.0)),
                    ),
                    const SizedBox(height: 8),
                    _ViewerControl(
                      icon: Icons.fit_screen,
                      onTap: () => setState(() => _zoom = 1.0),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),

        // Bottom toolbar
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          decoration: const BoxDecoration(
            color: AppColors.bgSurface,
            border: Border(
              top: BorderSide(color: AppColors.borderSubtle, width: 0.5),
            ),
          ),
          child: SafeArea(
            top: false,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                _ToolbarButton(
                  icon: Icons.grid_on,
                  label: 'Wireframe',
                  isActive: _wireframe,
                  onTap: () => setState(() => _wireframe = !_wireframe),
                ),
                _ToolbarButton(
                  icon: Icons.straighten,
                  label: 'Measure',
                  onTap: () {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Tap two points to measure distance')),
                    );
                  },
                ),
                _ToolbarButton(
                  icon: Icons.center_focus_strong,
                  label: 'Axes',
                  isActive: _showAxes,
                  onTap: () => setState(() => _showAxes = !_showAxes),
                ),
                _ToolbarButton(
                  icon: Icons.file_open_outlined,
                  label: 'New File',
                  onTap: _pickFile,
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _FormatChip extends StatelessWidget {
  final String label;
  const _FormatChip({required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: AppColors.bgCard,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppColors.borderSubtle),
      ),
      child: Text(
        label,
        style: const TextStyle(
          fontFamily: AppFonts.mono,
          fontSize: 11,
          fontWeight: FontWeight.w500,
          color: AppColors.textMuted,
        ),
      ),
    );
  }
}

class _ViewerControl extends StatelessWidget {
  final IconData icon;
  final VoidCallback onTap;

  const _ViewerControl({required this.icon, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(
          color: AppColors.bgCard.withOpacity(0.9),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: AppColors.borderDefault),
        ),
        child: Icon(icon, color: AppColors.textPrimary, size: 20),
      ),
    );
  }
}

class _ToolbarButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool isActive;
  final VoidCallback onTap;

  const _ToolbarButton({
    required this.icon,
    required this.label,
    this.isActive = false,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            icon,
            color: isActive ? AppColors.accent : AppColors.textMuted,
            size: 22,
          ),
          const SizedBox(height: 4),
          Text(
            label,
            style: TextStyle(
              fontFamily: AppFonts.body,
              fontSize: 10,
              color: isActive ? AppColors.accent : AppColors.textMuted,
            ),
          ),
        ],
      ),
    );
  }
}
