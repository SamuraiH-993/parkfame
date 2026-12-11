import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:google_mlkit_text_recognition/google_mlkit_text_recognition.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import '../app_state.dart';
import '../theme.dart';
import '../utils.dart';

class CheckInScreen extends StatefulWidget {
  const CheckInScreen({super.key});
  @override
  State<CheckInScreen> createState() => _CheckInScreenState();
}

class _CheckInScreenState extends State<CheckInScreen> {
  final _picker = ImagePicker();
  final _plate = TextEditingController();
  final _owner = TextEditingController();
  final _phone = TextEditingController();

  Uint8List? _photo;
  String? _detected; // what the scanner read (null = nothing found)
  bool _manual = false; // true after "Scan failed - enter plate manually"
  bool _scanning = false;
  bool _busy = false;
  String _size = 'small';
  String _type = 'standard';
  bool _paid = true;
  DateTime? _backdate;
  String? _err;

  @override
  void dispose() {
    _plate.dispose();
    _owner.dispose();
    _phone.dispose();
    super.dispose();
  }

  /// Finds a number plate in the text the scanner read. Examples: UBA123X, UAB 456C, UG123A.
  String? _findPlate(RecognizedText r) {
    final re = RegExp(r'[A-Z]{2,3}[0-9]{3,4}[A-Z]?');
    for (final b in r.blocks) {
      for (final l in b.lines) {
        final m = re.firstMatch(normPlate(l.text));
        if (m != null) return m.group(0);
      }
    }
    final m = re.firstMatch(normPlate(r.text));
    return m?.group(0);
  }

  Future<void> _takePhoto() async {
    setState(() => _err = null);
    XFile? x;
    try {
      x = await _picker.pickImage(source: ImageSource.camera, imageQuality: 55, maxWidth: 1000);
    } catch (e) {
      setState(() => _err = 'Could not open the camera. Allow camera access for ParkFame in the phone settings.');
      return;
    }
    if (x == null) return;
    final bytes = await x.readAsBytes();
    if (bytes.length > 650000) {
      setState(() => _err = 'The photo is too large. Move a little further away and try again.');
      return;
    }
    setState(() {
      _photo = bytes;
      _detected = null;
      _manual = false;
      _scanning = true;
      _plate.clear();
    });
    final recognizer = TextRecognizer(script: TextRecognitionScript.latin);
    try {
      final result = await recognizer.processImage(InputImage.fromFilePath(x.path));
      final found = _findPlate(result);
      if (!mounted) return;
      setState(() {
        _detected = found;
        if (found != null) _plate.text = found;
      });
    } catch (_) {
      // scanner failed: the attendant can enter the plate manually
    } finally {
      await recognizer.close();
      if (mounted) setState(() => _scanning = false);
    }
  }

  Future<void> _pickBackdate() async {
    final now = DateTime.now();
    final d = await showDatePicker(context: context, initialDate: now, firstDate: now.subtract(const Duration(days: 60)), lastDate: now);
    if (d == null || !mounted) return;
    final t = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(now));
    if (t == null) return;
    var when = DateTime(d.year, d.month, d.day, t.hour, t.minute);
    if (when.isAfter(now)) when = now;
    setState(() => _backdate = when);
  }

  void _reset() {
    setState(() {
      _photo = null;
      _detected = null;
      _manual = false;
      _plate.clear();
      _owner.clear();
      _phone.clear();
      _size = 'small';
      _type = 'standard';
      _paid = true;
      _backdate = null;
      _err = null;
    });
  }

  Future<void> _submit() async {
    final st = context.read<AppState>();
    final plate = normPlate(_plate.text);
    if (_photo == null) {
      setState(() => _err = 'Take a photo of the number plate first.');
      return;
    }
    if (plate.length < 3) {
      setState(() => _err = 'Enter the number plate (at least 3 letters or digits).');
      return;
    }
    final scanned = !_manual && _detected != null && plate == _detected;
    setState(() {
      _busy = true;
      _err = null;
    });
    try {
      final sent = await st.submitCheckIn(
        plate: plate,
        size: _size,
        ownerName: _owner.text.trim(),
        ownerPhone: _phone.text.trim(),
        photo: _photo!,
        plateSource: scanned ? 'scan' : 'manual',
        detectedPlate: _detected,
        entryAt: _backdate,
        parkingType: _type,
        paid: _paid,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(sent ? '$plate checked in' : '$plate saved on this phone and will be sent when there is a signal')));
      _reset();
    } catch (e) {
      if (mounted) setState(() => _err = e.toString());
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final plate = normPlate(_plate.text);
    final locked = _detected != null && !_manual; // a scanned plate cannot be edited
    final monthly = plate.length >= 3 && s.isMonthlyPlate(plate);
    final fee = s.lot == null ? 0 : s.firstFee(_size, _type, plate);

    return SafeArea(
      child: ListView(padding: const EdgeInsets.all(16), children: [
        const Text('Check in', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
        const SizedBox(height: 14),
        GestureDetector(
          onTap: _busy ? null : _takePhoto,
          child: Container(
            height: 200,
            decoration: BoxDecoration(color: Brand.surface, borderRadius: BorderRadius.circular(18)),
            clipBehavior: Clip.antiAlias,
            child: _photo == null
                ? const Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Icon(Icons.add_a_photo_rounded, size: 46, color: Brand.accent),
                    SizedBox(height: 10),
                    Text('Tap to photograph the number plate', style: TextStyle(color: Brand.muted)),
                  ])
                : Stack(fit: StackFit.expand, children: [
                    Image.memory(_photo!, fit: BoxFit.cover),
                    if (_scanning) Container(color: Colors.black54, child: const Center(child: CircularProgressIndicator())),
                  ]),
          ),
        ),
        if (_photo != null) Align(alignment: Alignment.centerRight, child: TextButton.icon(onPressed: _busy ? null : _takePhoto, icon: const Icon(Icons.refresh_rounded), label: const Text('Retake photo'))),
        const SizedBox(height: 10),
        TextField(
          controller: _plate,
          readOnly: locked || _photo == null,
          textCapitalization: TextCapitalization.characters,
          onChanged: (_) => setState(() {}),
          style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, letterSpacing: 1.5),
          decoration: InputDecoration(
            hintText: _photo == null ? 'Number plate (take the photo first)' : (_scanning ? 'Reading the plate...' : 'Number plate'),
            prefixIcon: Icon(locked ? Icons.lock_outline_rounded : Icons.pin_rounded),
          ),
        ),
        if (_photo != null && !_scanning) ...[
          const SizedBox(height: 6),
          if (_detected == null && !_manual)
            const Text('The scanner could not read the plate.', style: TextStyle(color: Brand.warn, fontSize: 12))
          else if (locked)
            const Text('Plate read by the scanner. It cannot be edited.', style: TextStyle(color: Brand.ok, fontSize: 12)),
          if (!_manual)
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: () => setState(() => _manual = true),
                icon: const Icon(Icons.edit_rounded, size: 18),
                label: const Text('Scan failed - enter plate manually'),
              ),
            )
          else
            const Text('Manual entry. It will be flagged for the admin.', style: TextStyle(color: Brand.warn, fontSize: 12)),
        ],
        if (monthly) ...[
          const SizedBox(height: 8),
          const Text('Monthly payer: UGX 2,000 per night.', style: TextStyle(color: Brand.ok, fontWeight: FontWeight.w700)),
        ],
        const SizedBox(height: 16),
        const Text('Vehicle', style: TextStyle(color: Brand.muted)),
        const SizedBox(height: 6),
        Wrap(spacing: 8, children: [
          ChoiceChip(label: const Text('Car'), selected: _size == 'small', onSelected: (_) => setState(() => _size = 'small')),
          ChoiceChip(label: const Text('Motorcycle'), selected: _size == 'motorcycle', onSelected: (_) => setState(() => _size = 'motorcycle')),
        ]),
        const SizedBox(height: 14),
        const Text('Parking type', style: TextStyle(color: Brand.muted)),
        const SizedBox(height: 6),
        Wrap(spacing: 8, children: [
          ChoiceChip(label: const Text('Standard'), selected: _type == 'standard', onSelected: (_) => setState(() => _type = 'standard')),
          ChoiceChip(label: const Text('Day parking'), selected: _type == 'day', onSelected: (_) => setState(() => _type = 'day')),
        ]),
        const SizedBox(height: 14),
        TextField(controller: _owner, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(hintText: 'Owner name (optional)', prefixIcon: Icon(Icons.person_outline_rounded))),
        const SizedBox(height: 10),
        TextField(controller: _phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(hintText: 'Owner phone (optional)', prefixIcon: Icon(Icons.phone_outlined))),
        const SizedBox(height: 10),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: _paid,
          onChanged: (v) => setState(() => _paid = v),
          title: Text('Customer paid ${money(fee)} now'),
          subtitle: const Text('Switch off if they have not paid yet.', style: TextStyle(fontSize: 12)),
        ),
        if (s.isAdmin)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.history_toggle_off_rounded, color: Brand.accent),
            title: Text(_backdate == null ? 'Back-date the entry (admin)' : 'Entered ${fmtDateTime(_backdate!)}'),
            trailing: _backdate == null ? null : IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => setState(() => _backdate = null)),
            onTap: _pickBackdate,
          ),
        if (_err != null) ...[
          const SizedBox(height: 8),
          Text(_err!, style: const TextStyle(color: Brand.danger)),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _busy || _scanning ? null : _submit,
          child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5)) : const Text('Check in vehicle'),
        ),
        const SizedBox(height: 24),
      ]),
    );
  }
}
