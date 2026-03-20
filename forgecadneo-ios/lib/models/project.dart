class Project {
  final String id;
  final String name;
  final String? description;
  final String status;
  final String? thumbnailUrl;
  final String? stlUrl;
  final String? scadCode;
  final DateTime createdAt;
  final DateTime updatedAt;

  const Project({
    required this.id,
    required this.name,
    this.description,
    required this.status,
    this.thumbnailUrl,
    this.stlUrl,
    this.scadCode,
    required this.createdAt,
    required this.updatedAt,
  });

  factory Project.fromJson(Map<String, dynamic> json) {
    return Project(
      id: json['id'] ?? '',
      name: json['name'] ?? 'Untitled',
      description: json['description'],
      status: json['status'] ?? 'draft',
      thumbnailUrl: json['thumbnail_url'],
      stlUrl: json['stl_url'],
      scadCode: json['scad_code'],
      createdAt: DateTime.tryParse(json['created_at'] ?? '') ?? DateTime.now(),
      updatedAt: DateTime.tryParse(json['updated_at'] ?? '') ?? DateTime.now(),
    );
  }
}
