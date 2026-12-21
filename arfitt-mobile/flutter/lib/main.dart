import 'package:flutter/services.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:material_ui/material_ui.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:url_launcher/url_launcher.dart';

import 'bundled_frontend.dart';

const _localMode = kDebugMode && bool.fromEnvironment('ARFITT_LOCAL');

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final frontend =
      !_localMode &&
          BundledFrontend.enabled &&
          defaultTargetPlatform == TargetPlatform.android
      ? await BundledFrontend.load()
      : null;
  runApp(ArFittApp(frontend: frontend));
}

class ArFittApp extends StatelessWidget {
  const ArFittApp({super.key, this.frontend});

  final BundledFrontend? frontend;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'ARFitt',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(colorSchemeSeed: const Color(0xFF397F84)),
    home: _StorePage(frontend: frontend),
  );
}

class _StorePage extends StatefulWidget {
  const _StorePage({this.frontend});

  final BundledFrontend? frontend;

  @override
  State<_StorePage> createState() => _StorePageState();
}

class _StorePageState extends State<_StorePage> {
  static final _home = WebUri(
    _localMode ? 'http://localhost:3000/' : 'https://arfitt.com/',
  );
  InAppWebViewController? _controller;
  int _progress = 0;
  bool _failed = false;

  bool _trusted(Uri? url) {
    if (url == null) return false;
    if (_localMode) {
      return url.scheme == 'http' &&
          url.host == 'localhost' &&
          url.port == 3000;
    }
    return url.scheme == 'https' &&
        url.port == 443 &&
        (url.host == 'arfitt.com' || url.host == 'www.arfitt.com');
  }

  Future<NavigationActionPolicy> _navigate(NavigationAction action) async {
    final url = action.request.url;
    if (_trusted(url) || !action.isForMainFrame) {
      return NavigationActionPolicy.ALLOW;
    }
    if (url != null && url.scheme == 'https') {
      await launchUrl(url, mode: LaunchMode.externalApplication);
    }
    return NavigationActionPolicy.CANCEL;
  }

  Future<PermissionResponse> _permission(PermissionRequest request) async {
    final cameraOnly =
        request.resources.length == 1 &&
        request.resources.single == PermissionResourceType.CAMERA;
    var action = PermissionResponseAction.DENY;
    if (_trusted(request.origin) && cameraOnly) {
      if (defaultTargetPlatform == TargetPlatform.iOS) {
        action = PermissionResponseAction.PROMPT;
      } else if ((await Permission.camera.request()).isGranted) {
        action = PermissionResponseAction.GRANT;
      }
    }
    return PermissionResponse(resources: request.resources, action: action);
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    onPopInvokedWithResult: (didPop, _) async {
      final controller = _controller;
      if (!didPop && controller != null && await controller.canGoBack()) {
        await controller.goBack();
      } else if (!didPop &&
          context.mounted &&
          Theme.of(context).platform == TargetPlatform.android) {
        await SystemNavigator.pop();
      }
    },
    child: Scaffold(
      body: SafeArea(
        child: Stack(
          children: [
            InAppWebView(
              initialUrlRequest: URLRequest(url: _home),
              initialSettings: InAppWebViewSettings(
                useShouldOverrideUrlLoading: true,
                useShouldInterceptRequest: widget.frontend != null,
                allowsInlineMediaPlayback: true,
                mediaPlaybackRequiresUserGesture: false,
                allowFileAccess: false,
              ),
              onWebViewCreated: (controller) => _controller = controller,
              shouldOverrideUrlLoading: (_, action) => _navigate(action),
              shouldInterceptRequest: (_, request) async =>
                  widget.frontend?.respond(request),
              onPermissionRequest: (_, request) => _permission(request),
              onLoadStart: (_, _) => setState(() => _failed = false),
              onProgressChanged: (_, progress) =>
                  setState(() => _progress = progress),
              onReceivedError: (_, request, _) {
                if (request.isForMainFrame == true) {
                  setState(() => _failed = true);
                }
              },
            ),
            if (!_failed && _progress < 100)
              LinearProgressIndicator(value: _progress / 100),
            if (_failed)
              Positioned.fill(
                child: ColoredBox(
                  color: Theme.of(context).colorScheme.surface,
                  child: Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Text(
                          _localMode
                              ? 'Could not reach ARFitt on your PC. Check the local server and Android port forwarding.'
                              : 'Could not load ARFitt. Check your connection.',
                        ),
                        const SizedBox(height: 12),
                        FilledButton(
                          onPressed: () => _controller?.loadUrl(
                            urlRequest: URLRequest(url: _home),
                          ),
                          child: const Text('Try again'),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    ),
  );
}
