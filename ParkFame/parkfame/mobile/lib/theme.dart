import 'package:flutter/material.dart';

/// Colours, shapes and wording are shared with the admin panel (admin/src/styles.css), so both look like one product.
class Brand {
  static const navy = Color(0xFF0B1730);
  static const surface = Color(0xFF14223F);
  static const surface2 = Color(0xFF1C2D52);
  static const accent = Color(0xFF00D1A0);
  static const muted = Color(0xFF8DA0C0);
  static const danger = Color(0xFFFF5C6C);
  static const warn = Color(0xFFFFB84D);
  static const ok = Color(0xFF3DDC97);
  static const blue = Color(0xFF5B8CFF);
  static const line = Color(0x298DA0C0); // muted at 16%
  static const text = Color(0xFFF2F6FC);
}

ThemeData buildTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: Brand.accent, brightness: Brightness.dark).copyWith(
    primary: Brand.accent,
    onPrimary: Brand.navy,
    surface: Brand.surface,
    error: Brand.danger,
    surfaceContainerHigh: Brand.surface2,
  );
  final base = ThemeData(useMaterial3: true, colorScheme: scheme, brightness: Brightness.dark);
  return base.copyWith(
    scaffoldBackgroundColor: Brand.navy,
    canvasColor: Brand.navy,
    textTheme: base.textTheme.apply(bodyColor: Brand.text, displayColor: Brand.text),
    appBarTheme: const AppBarTheme(backgroundColor: Brand.navy, foregroundColor: Colors.white, elevation: 0),
    dividerColor: Brand.line,
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Brand.surface,
      hintStyle: const TextStyle(color: Brand.muted),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Brand.accent, width: 1.5)),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: Brand.accent,
        foregroundColor: Brand.navy,
        disabledBackgroundColor: Brand.surface2,
        disabledForegroundColor: Brand.muted,
        padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 20),
        textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: Brand.text,
        side: const BorderSide(color: Brand.line),
        padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 20),
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(foregroundColor: Brand.accent, textStyle: const TextStyle(fontWeight: FontWeight.w700)),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Brand.surface,
      height: 68,
      indicatorColor: Brand.accent.withValues(alpha: .18),
      iconTheme: WidgetStateProperty.resolveWith((states) => IconThemeData(color: states.contains(WidgetState.selected) ? Brand.accent : Brand.muted)),
      labelTextStyle: WidgetStateProperty.resolveWith((states) => TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w700,
            color: states.contains(WidgetState.selected) ? Brand.accent : Brand.muted,
          )),
    ),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith((states) => states.contains(WidgetState.selected) ? Brand.navy : Brand.muted),
      trackColor: WidgetStateProperty.resolveWith((states) => states.contains(WidgetState.selected) ? Brand.accent : Brand.surface2),
      trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: Brand.accent),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: Brand.surface2,
      contentTextStyle: const TextStyle(color: Brand.text, fontWeight: FontWeight.w600),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
  );
}
