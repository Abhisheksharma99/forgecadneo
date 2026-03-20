import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:forgecadneo/models/user.dart';
import 'package:forgecadneo/services/api_client.dart';

class AuthState {
  final User? user;
  final bool isLoading;
  final String? error;

  const AuthState({this.user, this.isLoading = false, this.error});

  bool get isAuthenticated => user != null;

  AuthState copyWith({User? user, bool? isLoading, String? error}) {
    return AuthState(
      user: user ?? this.user,
      isLoading: isLoading ?? this.isLoading,
      error: error,
    );
  }
}

class AuthNotifier extends StateNotifier<AsyncValue<AuthState>> {
  final ApiClient _api = ApiClient();

  AuthNotifier() : super(const AsyncValue.data(AuthState())) {
    _checkAuth();
  }

  Future<void> _checkAuth() async {
    state = const AsyncValue.loading();
    try {
      final token = await _api.getAccessToken();
      if (token != null) {
        final response = await _api.dio.get('/api/auth/me');
        if (response.statusCode == 200) {
          final user = User.fromJson(response.data);
          state = AsyncValue.data(AuthState(user: user));
          return;
        }
      }
      state = const AsyncValue.data(AuthState());
    } catch (e) {
      state = const AsyncValue.data(AuthState());
    }
  }

  Future<void> login(String email, String password) async {
    state = const AsyncValue.data(AuthState(isLoading: true));
    try {
      final response = await _api.dio.post('/api/auth/login', data: {
        'email': email,
        'password': password,
      });

      if (response.statusCode == 200) {
        await _api.setTokens(
          accessToken: response.data['access_token'],
          refreshToken: response.data['refresh_token'],
        );

        final userResponse = await _api.dio.get('/api/auth/me');
        final user = User.fromJson(userResponse.data);
        state = AsyncValue.data(AuthState(user: user));
      }
    } catch (e) {
      String message = 'Login failed. Please check your credentials.';
      state = AsyncValue.data(AuthState(error: message));
    }
  }

  Future<void> register({
    required String email,
    required String username,
    required String password,
    String? fullName,
    String? phone,
    String? company,
  }) async {
    state = const AsyncValue.data(AuthState(isLoading: true));
    try {
      final response = await _api.dio.post('/api/auth/register', data: {
        'email': email,
        'username': username,
        'password': password,
        if (fullName != null) 'full_name': fullName,
        if (phone != null) 'phone': phone,
        if (company != null) 'company': company,
      });

      if (response.statusCode == 200 || response.statusCode == 201) {
        // Auto-login after registration
        await login(email, password);
      }
    } catch (e) {
      String message = 'Registration failed. Please try again.';
      state = AsyncValue.data(AuthState(error: message));
    }
  }

  Future<void> logout() async {
    try {
      await _api.dio.post('/api/auth/logout');
    } catch (_) {}
    await _api.clearTokens();
    state = const AsyncValue.data(AuthState());
  }

  Future<void> forgotPassword(String email) async {
    await _api.dio.post('/api/auth/forgot-password', data: {'email': email});
  }
}

final authStateProvider =
    StateNotifierProvider<AuthNotifier, AsyncValue<AuthState>>((ref) {
  return AuthNotifier();
});
