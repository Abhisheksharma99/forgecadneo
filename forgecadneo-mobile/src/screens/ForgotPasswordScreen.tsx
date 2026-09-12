import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { forgotPassword } from '../api/auth';
import { getApiErrorMessage } from '../api/client';
import styles from './styles/AuthStyles';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleRequestReset = async () => {
    const trimmed = email.trim();
    if (!trimmed) {
      setError('Please enter your email address');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Please enter a valid email address');
      return;
    }

    setError('');
    setIsLoading(true);
    try {
      await forgotPassword(trimmed);
      setSuccess(true);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to send reset email. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const goToLogin = () => router.replace('/(auth)/login');

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.logoContainer}>
          <Text style={styles.logoText}>ForgeCad</Text>
          <Text style={styles.logoSubtext}>Neo</Text>
        </View>

        <View style={styles.formContainer}>
          {success ? (
            <View>
              <Text style={styles.title}>Check Your Email</Text>
              <Text style={styles.subtitle}>
                If an account exists for <Text style={styles.highlight}>{email.trim()}</Text>, we sent a 6-digit reset code.
              </Text>
              <Text style={styles.infoText}>The code expires in 1 hour. If you don't see it, check your spam folder.</Text>

              <TouchableOpacity
                style={styles.primaryButton}
                onPress={() => router.push({ pathname: '/(auth)/reset-password', params: { email: email.trim() } })}
                activeOpacity={0.8}
              >
                <Text style={styles.buttonText}>Enter Reset Code</Text>
              </TouchableOpacity>

              <TouchableOpacity style={[styles.primaryButton, styles.buttonOutlined]} onPress={goToLogin} activeOpacity={0.8}>
                <Text style={[styles.buttonText, styles.buttonTextOutlined]}>Back to Sign In</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View>
              <Text style={styles.title}>Forgot Password?</Text>
              <Text style={styles.subtitle}>Enter your email and we'll send you a reset code</Text>

              {error ? (
                <View style={styles.errorContainer}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Email</Text>
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor="#6b7280"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  autoComplete="email"
                  textContentType="emailAddress"
                  onSubmitEditing={handleRequestReset}
                />
              </View>

              <TouchableOpacity
                style={[styles.primaryButton, isLoading && styles.buttonDisabled]}
                onPress={handleRequestReset}
                disabled={isLoading}
                activeOpacity={0.8}
              >
                {isLoading ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.buttonText}>Send Reset Code</Text>}
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <TouchableOpacity onPress={goToLogin}>
            <Text style={styles.footerLink}>← Back to Sign In</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
