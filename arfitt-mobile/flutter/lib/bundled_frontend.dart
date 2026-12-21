import 'package:archive/archive.dart';
import 'package:flutter/services.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';

class BundledFrontend {
  BundledFrontend._(this._files);

  static const enabled = bool.fromEnvironment('ARFITT_BUNDLED_FRONTEND');
  static const _mimeTypes = {
    'html': 'text/html',
    'js': 'application/javascript',
    'css': 'text/css',
    'json': 'application/json',
    'map': 'application/json',
    'png': 'image/png',
    'jpeg': 'image/jpeg',
    'jpg': 'image/jpeg',
    'svg': 'image/svg+xml',
    'ico': 'image/x-icon',
    'glb': 'model/gltf-binary',
    'wasm': 'application/wasm',
    'woff2': 'font/woff2',
  };

  final Map<String, ArchiveFile> _files;

  static Future<BundledFrontend> load() async {
    final data = await rootBundle.load('assets/web/frontend.zip');
    final archive = ZipDecoder().decodeBytes(Uint8List.sublistView(data));
    final files = {
      for (final file in archive.files)
        if (file.isFile) file.name.replaceAll('\\', '/'): file,
    };
    if (!files.containsKey('index.html')) {
      throw StateError('The bundled ARFitt frontend has no index.html.');
    }
    return BundledFrontend._(files);
  }

  WebResourceResponse? respond(WebResourceRequest request) {
    final url = request.url;
    if (request.method != 'GET' ||
        url.scheme != 'https' ||
        url.host != 'arfitt.com' ||
        url.port != 443) {
      return null;
    }

    // Main-frame routes go through the React router. Only files included in
    // the build are intercepted for subresources, so API calls stay online.
    final route = url.pathSegments.join('/');
    final isPage =
        request.isForMainFrame == true &&
        !route.startsWith('api/') &&
        !route.split('/').last.contains('.');
    final path = isPage ? 'index.html' : route;
    final file = _files[path];
    if (file == null) return null;

    return WebResourceResponse(
      data: file.content,
      contentType:
          _mimeTypes[path.split('.').last] ?? 'application/octet-stream',
      statusCode: 200,
      reasonPhrase: 'OK',
      headers: {'Cache-Control': 'no-store'},
    );
  }
}
