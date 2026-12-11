package com.seacat.farmvillage;

import android.content.res.AssetManager;
import android.util.Log;

import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 🗂️ 팜 월드 웹 파일을 폰 안(127.0.0.1)에서만 내보내는 아주 작은 파일 서버.
 *
 * 왜 필요한가:
 *  - file:// 로 웹 게임을 열면 브라우저가 Web Worker, 모듈 동적 import, getUserMedia(카메라)를 막아요.
 *  - 127.0.0.1(localhost)은 안드로이드 크롬/웹뷰가 '안전한 출처'로 봐 주기 때문에
 *    https 로 연 것과 똑같이 카메라·손 인식·서비스 워커가 동작해요.
 *  - 인터넷이 없어도 앱 안의 파일만 읽으므로 게임이 바로 켜져요.
 */
public final class AssetServer {

    private static final String TAG = "FarmAsset";
    private static final Map<String, String> MIME = new HashMap<>();

    static {
        MIME.put("html", "text/html; charset=utf-8");
        MIME.put("htm", "text/html; charset=utf-8");
        MIME.put("js", "text/javascript; charset=utf-8");
        MIME.put("mjs", "text/javascript; charset=utf-8");
        MIME.put("css", "text/css; charset=utf-8");
        MIME.put("json", "application/json; charset=utf-8");
        MIME.put("webmanifest", "application/manifest+json; charset=utf-8");
        MIME.put("txt", "text/plain; charset=utf-8");
        MIME.put("wasm", "application/wasm");
        MIME.put("task", "application/octet-stream");
        MIME.put("bin", "application/octet-stream");
        MIME.put("png", "image/png");
        MIME.put("jpg", "image/jpeg");
        MIME.put("jpeg", "image/jpeg");
        MIME.put("webp", "image/webp");
        MIME.put("gif", "image/gif");
        MIME.put("svg", "image/svg+xml");
        MIME.put("ico", "image/x-icon");
        MIME.put("mp3", "audio/mpeg");
        MIME.put("m4a", "audio/mp4");
        MIME.put("wav", "audio/wav");
        MIME.put("ogg", "audio/ogg");
        MIME.put("mp4", "video/mp4");
        MIME.put("webm", "video/webm");
        MIME.put("glb", "model/gltf-binary");
        MIME.put("gltf", "model/gltf+json");
        MIME.put("ttf", "font/ttf");
        MIME.put("woff", "font/woff");
        MIME.put("woff2", "font/woff2");
    }

    private final AssetManager assets;
    private final String root;
    /** 🔄 앱에서 내려받아 적용한 최신 웹 파일 폴더(없으면 null) — APK 안 파일보다 먼저 봐요. */
    private final File overlay;
    private final ExecutorService pool = Executors.newFixedThreadPool(6);
    private ServerSocket server;
    private volatile boolean running = false;

    public AssetServer(AssetManager assets, String root) {
        this(assets, root, null);
    }

    public AssetServer(AssetManager assets, String root, File overlay) {
        this.assets = assets;
        this.root = root;
        this.overlay = overlay;
    }

    /** 서버를 켜고 실제로 열린 포트 번호를 돌려줘요. */
    public int start() throws IOException {
        server = new ServerSocket(0, 24, InetAddress.getByName("127.0.0.1"));
        running = true;
        Thread t = new Thread(new Runnable() {
            @Override
            public void run() {
                loop();
            }
        }, "farm-asset-server");
        t.setDaemon(true);
        t.start();
        Log.i(TAG, "웹 파일 서버 시작 · http://127.0.0.1:" + server.getLocalPort() + "/" + root + "/");
        return server.getLocalPort();
    }

    public void stop() {
        running = false;
        try {
            if (server != null) server.close();
        } catch (IOException ignored) {
        }
        pool.shutdownNow();
    }

    private void loop() {
        while (running) {
            final Socket socket;
            try {
                socket = server.accept();
            } catch (IOException e) {
                if (running) Log.w(TAG, "accept 실패: " + e);
                continue;
            }
            try {
                pool.execute(new Runnable() {
                    @Override
                    public void run() {
                        serve(socket);
                    }
                });
            } catch (Exception e) {
                try {
                    socket.close();
                } catch (IOException ignored) {
                }
            }
        }
    }

    private void serve(Socket socket) {
        try {
            socket.setSoTimeout(20000);
            InputStream in = socket.getInputStream();
            String requestLine = readLine(in);
            if (requestLine == null || requestLine.isEmpty()) return;
            String header;
            int guard = 0;
            while ((header = readLine(in)) != null && !header.isEmpty() && guard++ < 200) {
                // 헤더는 쓰지 않아요(캐시·범위 요청 없이 항상 전체 파일을 보냄)
            }

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) {
                writeText(socket, 400, "Bad Request", "text/plain; charset=utf-8", "bad request");
                return;
            }
            String method = parts[0].toUpperCase(Locale.ROOT);
            boolean head = "HEAD".equals(method);
            if (!head && !"GET".equals(method)) {
                writeText(socket, 405, "Method Not Allowed", "text/plain; charset=utf-8", "method not allowed");
                return;
            }

            String target = parts[1];
            String path;
            try {
                URI uri = new URI(target.startsWith("/") ? target : "/");
                path = uri.getPath();
            } catch (Exception e) {
                path = target;
            }
            if (path == null || path.isEmpty()) path = "/";
            if (path.endsWith("/")) path += "index.html";
            String rel = path.startsWith("/") ? path.substring(1) : path;
            if (rel.contains("..") || rel.contains("\\")) {
                writeText(socket, 403, "Forbidden", "text/plain; charset=utf-8", "forbidden");
                return;
            }

            // ① 앱에서 적용한 패치(www_patch)가 있으면 그 파일을 먼저 써요
            InputStream file = openPatch(rel);
            long fileLen = -1L;
            if (file != null) {
                try {
                    fileLen = Math.max(0L, new File(overlay, rel).length());
                } catch (Exception ignored) {
                }
            }
            // ② 없으면 APK 안에 담긴 원래 파일(assets/www)로 넘어가요
            if (file == null) {
                String assetPath = root + "/" + rel;
                try {
                    file = assets.open(assetPath);
                } catch (IOException e) {
                    Log.v(TAG, "404 " + assetPath);
                    writeText(socket, 404, "Not Found", "text/plain; charset=utf-8", "not found: " + rel);
                    return;
                }
            }

            String mime = mimeOf(rel);
            try {
                OutputStream out = new BufferedOutputStream(socket.getOutputStream(), 32 * 1024);
                String head204 = "HTTP/1.1 200 OK\r\n"
                        + "Content-Type: " + mime + "\r\n"
                        + (fileLen >= 0 ? "Content-Length: " + fileLen + "\r\n" : "")
                        + "Cache-Control: no-store\r\n"
                        + "Access-Control-Allow-Origin: *\r\n"
                        + "Accept-Ranges: none\r\n"
                        + "X-Content-Type-Options: nosniff\r\n"
                        + "Connection: close\r\n\r\n";
                out.write(head204.getBytes(StandardCharsets.UTF_8));
                if (!head) {
                    byte[] buf = new byte[32 * 1024];
                    int n;
                    while ((n = file.read(buf)) > 0) out.write(buf, 0, n);
                }
                out.flush();
            } finally {
                try {
                    file.close();
                } catch (IOException ignored) {
                }
            }
        } catch (IOException e) {
            Log.v(TAG, "연결 종료: " + e);
        } finally {
            try {
                socket.close();
            } catch (IOException ignored) {
            }
        }
    }

    /** 패치 폴더 안의 파일을 열어요. 폴더 밖으로 나가는 경로면 null. */
    private InputStream openPatch(String rel) {
        if (overlay == null || rel.length() == 0) return null;
        try {
            File base = overlay.getCanonicalFile();
            File f = new File(base, rel).getCanonicalFile();
            String bp = base.getPath();
            String fp = f.getPath();
            if (!fp.equals(bp) && !fp.startsWith(bp + File.separator)) return null;   // 폴더 밖은 막아요
            if (!f.isFile()) return null;
            return new FileInputStream(f);
        } catch (Exception e) {
            Log.v(TAG, "패치 파일 열기 실패: " + rel + " · " + e);
            return null;
        }
    }

    private static void writeText(Socket socket, int code, String reason, String mime, String body) {
        try {
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            OutputStream out = socket.getOutputStream();
            String head = "HTTP/1.1 " + code + " " + reason + "\r\n"
                    + "Content-Type: " + mime + "\r\n"
                    + "Content-Length: " + bytes.length + "\r\n"
                    + "Connection: close\r\n\r\n";
            out.write(head.getBytes(StandardCharsets.UTF_8));
            out.write(bytes);
            out.flush();
        } catch (IOException ignored) {
        }
    }

    private static String mimeOf(String path) {
        int dot = path.lastIndexOf('.');
        if (dot >= 0 && dot < path.length() - 1) {
            String ext = path.substring(dot + 1).toLowerCase(Locale.ROOT);
            String mime = MIME.get(ext);
            if (mime != null) return mime;
        }
        return "application/octet-stream";
    }

    /** CRLF(또는 LF) 한 줄을 ASCII 로 읽어요. */
    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream(128);
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') buf.write(c);
            if (buf.size() > 8192) break;
        }
        if (c == -1 && buf.size() == 0) return null;
        return new String(buf.toByteArray(), StandardCharsets.ISO_8859_1);
    }
}
