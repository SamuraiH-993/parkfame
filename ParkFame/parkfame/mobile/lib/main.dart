import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'app_state.dart';
import 'config.dart';
import 'screens/login_screen.dart';
import 'screens/shell.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Supabase.initialize(url: sbUrl, anonKey: sbAnonKey);
  SystemChrome.setSystemUIOverlayStyle(SystemUiOverlayStyle.light);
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
      home: StreamBuilder<AuthState>(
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
