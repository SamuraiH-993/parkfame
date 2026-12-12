import 'package:flutter/material.dart';
import 'theme.dart';

/// The ParkFame "P" mark (same shape as the admin panel's logo).
class PfLogo extends StatelessWidget {
  final double size;
  const PfLogo({super.key, this.size = 84});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: Brand.accent,
        borderRadius: BorderRadius.circular(size * .3),
        boxShadow: [BoxShadow(color: Brand.accent.withValues(alpha: .38), blurRadius: size * .5, offset: Offset(0, size * .16))],
      ),
      child: Icon(Icons.local_parking_rounded, size: size * .62, color: Brand.navy),
    );
  }
}

/// "ParkFame" wordmark.
class PfWordmark extends StatelessWidget {
  final double size;
  const PfWordmark({super.key, this.size = 36});

  @override
  Widget build(BuildContext context) {
    return Text.rich(
      TextSpan(children: [
        const TextSpan(text: 'Park', style: TextStyle(fontWeight: FontWeight.w500)),
        TextSpan(text: 'Fame', style: TextStyle(fontWeight: FontWeight.w900, color: Brand.accent)),
      ]),
      textAlign: TextAlign.center,
      style: TextStyle(fontSize: size, letterSpacing: -size / 36, color: Colors.white),
    );
  }
}

/// A rounded surface, the basic building block of every screen.
class PfCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry margin;
  final Color? color;
  final Color? borderColor;
  const PfCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.margin = EdgeInsets.zero,
    this.color,
    this.borderColor,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: margin,
      padding: padding,
      decoration: BoxDecoration(
        color: color ?? Brand.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: borderColor ?? Brand.line),
      ),
      child: child,
    );
  }
}

/// Small coloured label ("Not paid", "Defaulted 2x", "Monthly" ...). Same look as the admin panel's tags.
class PfChip extends StatelessWidget {
  final String text;
  final Color color;
  const PfChip(this.text, this.color, {super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(color: color.withValues(alpha: .16), borderRadius: BorderRadius.circular(99)),
      child: Text(text.toUpperCase(), style: TextStyle(color: color, fontSize: 10, fontWeight: FontWeight.w800, letterSpacing: .3)),
    );
  }
}

/// Screen title with an optional one-line description (same pattern as the admin panel's page headers).
class PfHeader extends StatelessWidget {
  final String title;
  final String? subtitle;
  const PfHeader(this.title, {super.key, this.subtitle});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800, letterSpacing: -.5)),
        if (subtitle != null) ...[
          const SizedBox(height: 4),
          Text(subtitle!, style: const TextStyle(color: Brand.muted, fontSize: 13)),
        ],
      ]),
    );
  }
}

/// A figure with a small label above it (Parked, Cash today, Left today ...).
class PfStat extends StatelessWidget {
  final String label;
  final String value;
  final Color? color;
  const PfStat(this.label, this.value, {super.key, this.color});

  @override
  Widget build(BuildContext context) {
    return PfCard(
      padding: const EdgeInsets.all(12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Brand.muted, fontSize: 11, fontWeight: FontWeight.w600)),
        const SizedBox(height: 4),
        FittedBox(fit: BoxFit.scaleDown, child: Text(value, maxLines: 1, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: color))),
      ]),
    );
  }
}

/// Empty list message with an icon.
class PfEmpty extends StatelessWidget {
  final IconData icon;
  final String text;
  const PfEmpty(this.icon, this.text, {super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 56),
      child: Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 34, color: Brand.muted),
          const SizedBox(height: 10),
          Text(text, style: const TextStyle(color: Brand.muted)),
        ]),
      ),
    );
  }
}

/// The round badge with a car or motorcycle icon.
class PfVehicleBadge extends StatelessWidget {
  final String size; // 'small' (car) or 'motorcycle'
  final double box;
  const PfVehicleBadge(this.size, {super.key, this.box = 44});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: box,
      height: box,
      decoration: BoxDecoration(color: Brand.surface2, borderRadius: BorderRadius.circular(box * .28)),
      child: Icon(size == 'motorcycle' ? Icons.two_wheeler_rounded : Icons.directions_car_rounded, color: Brand.accent, size: box * .5),
    );
  }
}

/// Numbered step title used on the Check in screen.
class PfStep extends StatelessWidget {
  final int number;
  final String title;
  final String? hint;
  final bool done;
  const PfStep(this.number, this.title, {super.key, this.hint, this.done = false});

  @override
  Widget build(BuildContext context) {
    return Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
      Container(
        width: 26,
        height: 26,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: done ? Brand.accent : Brand.surface2, shape: BoxShape.circle),
        child: done
            ? const Icon(Icons.check_rounded, size: 16, color: Brand.navy)
            : Text('$number', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Brand.text)),
      ),
      const SizedBox(width: 10),
      Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
      if (hint != null) ...[
        const SizedBox(width: 8),
        Flexible(child: Text(hint!, style: const TextStyle(color: Brand.muted, fontSize: 12), overflow: TextOverflow.ellipsis)),
      ],
    ]);
  }
}
