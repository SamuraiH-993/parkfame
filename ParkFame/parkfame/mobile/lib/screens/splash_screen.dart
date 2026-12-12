import 'package:flutter/material.dart';
import '../theme.dart';
import '../widgets.dart';

/// Opening screen: the logo pops in, the name and tagline fade up, and a thin bar keeps moving until the app is ready.
/// The admin panel shows the same screen while it loads.
class SplashScreen extends StatefulWidget {
  final String tagline;
  /// true = skip the intro animation (used when the splash is shown a second time while the app loads its data).
  final bool instant;
  const SplashScreen({super.key, this.tagline = 'Smart parking, simplified', this.instant = false});
  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with TickerProviderStateMixin {
  late final AnimationController _intro = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))..forward();
  late final AnimationController _loop = AnimationController(vsync: this, duration: const Duration(milliseconds: 1300))..repeat();

  @override
  void initState() {
    super.initState();
    if (widget.instant) _intro.value = 1;
  }

  @override
  void dispose() {
    _intro.dispose();
    _loop.dispose();
    super.dispose();
  }

  Animation<double> _slice(double from, double to, Curve curve) =>
      CurvedAnimation(parent: _intro, curve: Interval(from, to, curve: curve));

  @override
  Widget build(BuildContext context) {
    final pop = _slice(0.0, 0.6, Curves.easeOutBack);
    final name = _slice(0.25, 0.75, Curves.easeOutCubic);
    final tag = _slice(0.45, 0.95, Curves.easeOutCubic);
    return Scaffold(
      body: Container(
        width: double.infinity,
        height: double.infinity,
        decoration: const BoxDecoration(
          gradient: RadialGradient(center: Alignment(0, -.3), radius: 1.0, colors: [Color(0xFF16305A), Brand.navy]),
        ),
        child: SafeArea(
          child: Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              ScaleTransition(
                scale: Tween<double>(begin: .55, end: 1).animate(pop),
                child: FadeTransition(opacity: _slice(0.0, 0.4, Curves.easeOut), child: const PfLogo(size: 96)),
              ),
              const SizedBox(height: 24),
              FadeTransition(
                opacity: name,
                child: SlideTransition(
                  position: Tween<Offset>(begin: const Offset(0, .4), end: Offset.zero).animate(name),
                  child: const PfWordmark(size: 40),
                ),
              ),
              const SizedBox(height: 8),
              FadeTransition(
                opacity: tag,
                child: Text(widget.tagline, style: const TextStyle(color: Brand.muted, fontSize: 14)),
              ),
              const SizedBox(height: 34),
              FadeTransition(
                opacity: tag,
                child: SizedBox(
                  width: 120,
                  height: 3,
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(3),
                    child: Stack(children: [
                      Container(color: Brand.muted.withValues(alpha: .2)),
                      AnimatedBuilder(
                        animation: _loop,
                        builder: (_, __) => Align(
                          alignment: Alignment(-1.4 + 3.8 * _loop.value, 0),
                          child: FractionallySizedBox(widthFactor: .4, child: Container(color: Brand.accent)),
                        ),
                      ),
                    ]),
                  ),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}
