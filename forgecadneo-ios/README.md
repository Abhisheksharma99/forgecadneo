# ForgeCadNeo iOS App

AI-Powered CAD Reconstruction Engine for iOS. Built with Flutter.

## Features

- **AI-Powered 3D Generation** — Text prompt or engineering drawing to parametric 3D CAD model
- **Multi-Model AI** — Six frontier models (GPT, Claude, Gemini) compete for best results
- **3D CAD Viewer** — View STL, STEP, IGES files with full 3D interaction
- **Drawing Upload** — Camera capture of engineering drawings for AI processing
- **Project Dashboard** — Manage projects, track history, iterate on designs
- **Multi-Format Export** — STL, STEP, IGES download
- **Secure Auth** — HTTP-only cookie auth with biometric login support

## Tech Stack

- **Flutter** 3.x (Dart)
- **State Management:** Riverpod
- **Routing:** GoRouter
- **Networking:** Dio with token refresh
- **3D Rendering:** flutter_3d_controller
- **Secure Storage:** flutter_secure_storage
- **Analytics:** Firebase Analytics + Crashlytics

## Project Structure

```
lib/
├── main.dart                    # App entry point
├── theme/
│   └── app_theme.dart          # Obsidian Forge design system
├── models/
│   ├── user.dart               # User model
│   └── project.dart            # Project model
├── services/
│   ├── api_client.dart         # Dio HTTP client with auth
│   ├── auth_service.dart       # Authentication state management
│   └── router.dart             # GoRouter configuration
├── screens/
│   ├── auth/
│   │   ├── login_screen.dart
│   │   ├── signup_screen.dart
│   │   └── forgot_password_screen.dart
│   ├── dashboard/
│   │   └── dashboard_screen.dart
│   ├── workflow/
│   │   └── workflow_screen.dart
│   ├── viewer/
│   │   └── viewer_screen.dart
│   └── profile/
│       └── profile_screen.dart
└── widgets/
    ├── main_shell.dart          # Bottom nav shell
    ├── forge_button.dart        # Branded button
    └── forge_text_field.dart    # Branded text field
```

## Setup

### Prerequisites
- Flutter SDK 3.2+
- Xcode 15+
- iOS 16+ deployment target
- CocoaPods

### Development
```bash
# Install dependencies
flutter pub get

# Run on iOS simulator
flutter run -d ios

# Build for release
flutter build ios --release
```

### Environment Configuration
Create a `.env` file (or configure in the app):
```
API_BASE_URL=https://forgecadneo.com
```

### App Store Deployment
1. Configure signing in Xcode
2. Set bundle identifier: `com.forgecadneo.app`
3. Generate app icons from the logo SVG (use flutter_launcher_icons)
4. Build: `flutter build ipa`
5. Upload via Transporter or `xcrun altool`

See `APP_STORE_METADATA.md` for full submission details.

## Design System

The app mirrors the web app's "Obsidian Forge" aesthetic:
- **Background:** #050506 (near-black)
- **Primary Accent:** #E8A23E (amber gold)
- **Secondary:** #818CF8 (indigo)
- **Typography:** Outfit (headings), Plus Jakarta Sans (body), JetBrains Mono (code)

## API Integration

The app communicates with the same FastAPI backend as the web app:
- Authentication: `/api/auth/*`
- Project management: `/api/projects/*`
- AI generation: `/api/correct-flow/*`
- Viewer: `/api/viewer/*`

## License

Proprietary - ForgeCadNeo
