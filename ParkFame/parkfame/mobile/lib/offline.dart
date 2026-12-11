import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:path_provider/path_provider.dart';

/// Small files kept on the phone: saved lists, the send-later queue and the photos waiting to be sent.
class LocalStore {
  static Directory? _dir;

  static Future<File> _file(String name) async {
    _dir ??= await getApplicationDocumentsDirectory();
    return File('${_dir!.path}/$name');
  }

  static Future<dynamic> readJson(String name) async {
    try {
      final f = await _file(name);
      if (!await f.exists()) return null;
      return jsonDecode(await f.readAsString());
    } catch (_) {
      return null;
    }
  }

  static Future<void> writeJson(String name, Object data) async {
    final f = await _file(name);
    final tmp = File('${f.path}.tmp');
    await tmp.writeAsString(jsonEncode(data), flush: true);
    await tmp.rename(f.path);
  }

  static Future<Uint8List?> readBytes(String name) async {
    try {
      final f = await _file(name);
      if (!await f.exists()) return null;
      return await f.readAsBytes();
    } catch (_) {
      return null;
    }
  }

  static Future<void> writeBytes(String name, Uint8List bytes) async {
    final f = await _file(name);
    await f.writeAsBytes(bytes, flush: true);
  }

  static Future<void> delete(String name) async {
    try {
      final f = await _file(name);
      if (await f.exists()) await f.delete();
    } catch (_) {}
  }
}

/// Something done on this phone that still has to reach the server: 'checkin', 'pay' or 'checkout'.
class PendingOp {
  final String id;
  final String type;
  final Map<String, dynamic> data;
  PendingOp(this.id, this.type, this.data);

  /// A check-in gets the id the server will give it (c_<clientId>), so the phone and the server agree.
  String get sessionId => type == 'checkin' ? 'c_$id' : (data['sessionId'] as String);
  String get plate => (data['plate'] ?? '') as String;

  Map<String, dynamic> toJson() => {'id': id, 'type': type, 'data': data};
  factory PendingOp.fromJson(Map<String, dynamic> j) => PendingOp(j['id'] as String, j['type'] as String, Map<String, dynamic>.from(j['data'] as Map));
}
