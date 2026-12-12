import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'app_state.dart';
import 'config.dart';
import 'screens/login_screen.dart';
import 'screens/shell.dart';
import 'screens/splash_screen.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Supabase.initialize(url: sbUrl, anonKey: sbAnonKey);
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.light,
    systemNavigationBarColor: Brand.surface,
    systemNavigationBarIconBrightness: Brightness.light,
  ));
  runApp(ChangeNotifierProvider(create: (_) => AppState(), child: const ParkFameApp()));
}

class ParkFameApp extends StatelessWidget {
  const ParkFameApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ParkFame',
      debugShowCheckedModeBanner: false,
      theme: buildTheme(),
      home: const _Gate(),
    );
  }
}

/// Shows the splash screen for a moment, then fades into the sign-in screen or the app.
class _Gate extends StatefulWidget {
  const _Gate();
  @override
  State<_Gate> createState() => _GateState();
}

class _GateState extends State<_Gate> {
  bool _splashDone = false;

  @override
  void initState() {
    super.initState();
    Future.delayed(const Duration(milliseconds: 1700), () {
      if (mounted) setState(() => _splashDone = true);
    });
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 450),
      child: !_splashDone
          ? const SplashScreen(key: ValueKey('splash'))
          : StreamBuilder<AuthState>(
              key: const ValueKey('app'),
              stream: Supabase.instance.client.auth.onAuthStateChange,
              builder: (context, snap) {
                // the saved sign-in is restored from the phone before the first screen is drawn
                final session = snap.data?.session ?? Supabase.instance.client.auth.currentSession;
                return session == null ? const LoginScreen() : const Shell();
              },
            ),
    );
  }
}
