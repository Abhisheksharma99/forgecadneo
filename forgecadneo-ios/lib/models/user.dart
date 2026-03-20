class User {
  final String id;
  final String email;
  final String username;
  final String? fullName;
  final String? phone;
  final String? company;
  final String? jobTitle;
  final String role;
  final int credits;
  final bool isVerified;
  final DateTime createdAt;

  const User({
    required this.id,
    required this.email,
    required this.username,
    this.fullName,
    this.phone,
    this.company,
    this.jobTitle,
    required this.role,
    required this.credits,
    required this.isVerified,
    required this.createdAt,
  });

  factory User.fromJson(Map<String, dynamic> json) {
    return User(
      id: json['id'] ?? '',
      email: json['email'] ?? '',
      username: json['username'] ?? '',
      fullName: json['full_name'],
      phone: json['phone'],
      company: json['company'],
      jobTitle: json['job_title'],
      role: json['role'] ?? 'user',
      credits: json['credits'] ?? 0,
      isVerified: json['is_verified'] ?? false,
      createdAt: DateTime.tryParse(json['created_at'] ?? '') ?? DateTime.now(),
    );
  }
}
