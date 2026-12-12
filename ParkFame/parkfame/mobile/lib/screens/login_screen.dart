import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:flutter/material.dart';
import '../theme.dart';
import '../widgets.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _email = TextEditingController();
  final _pass = TextEditingController();
  bool _busy = false, _hide = true;
  String? _err;

  Future<void> _login() async {
    if (_email.text.trim().isEmpty || _pass.text.isEmpty) {
      setState(() => _err = 'Enter your email and password.');
      return;
    }
    setState(() {
      _busy = true;
      _err = null;
    });
    try {
      await Supabase.instance.client.auth.signInWithPassword(email: _email.text.trim(), password: _pass.text);
    } on AuthRetryableFetchException {
      if (mounted) setState(() => _err = 'No internet connection.');
    } on AuthException catch (e) {
      final m = e.message.toLowerCase();
      final msg = m.contains('banned') || m.contains('disabled')
          ? 'This account has been disabled.'
          : m.contains('rate limit') || m.contains('too many')
              ? 'Too many attempts. Try again later.'
              : 'Wrong email or password.';
      if (mounted) setState(() => _err = msg);
    } catch (_) {
      if (mounted) setState(() => _err = 'Could not sign in. Check your connection.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(
          gradient: RadialGradient(center: Alignment(0, -.6), radius: 1.2, colors: [Color(0xFF16305A), Brand.navy]),
        ),
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Center(child: PfLogo(size: 84)),
                  const SizedBox(height: 22),
                  const PfWordmark(size: 38),
                  const SizedBox(height: 6),
                  const Text('Smart parking, simplified', textAlign: TextAlign.center, style: TextStyle(color: Brand.muted)),
                  const SizedBox(height: 34),
                  PfCard(
                    padding: const EdgeInsets.all(18),
                    color: Brand.surface,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      const Text('Sign in', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
                      const SizedBox(height: 16),
                      TextField(
                        controller: _email,
                        keyboardType: TextInputType.emailAddress,
                        autofillHints: const [AutofillHints.email],
                        decoration: const InputDecoration(hintText: 'Email', prefixIcon: Icon(Icons.mail_outline_rounded), fillColor: Brand.navy),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _pass,
                        obscureText: _hide,
                        onSubmitted: (_) => _login(),
                        decoration: InputDecoration(
                          hintText: 'Password',
                          fillColor: Brand.navy,
                          prefixIcon: const Icon(Icons.lock_outline_rounded),
                          suffixIcon: IconButton(icon: Icon(_hide ? Icons.visibility_off_outlined : Icons.visibility_outlined), onPressed: () => setState(() => _hide = !_hide)),
                        ),
                      ),
                      if (_err != null) ...[
                        const SizedBox(height: 14),
                        Text(_err!, style: const TextStyle(color: Brand.danger), textAlign: TextAlign.center),
                      ],
                      const SizedBox(height: 20),
                      FilledButton(
                        onPressed: _busy ? null : _login,
                        child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5)) : const Text('Sign in'),
                      ),
                    ]),
                  ),
                  const SizedBox(height: 18),
                  const Text('Accounts are created by your administrator.', textAlign: TextAlign.center, style: TextStyle(color: Brand.muted, fontSize: 12)),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
