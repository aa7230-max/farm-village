package com.seacat.farmvillage;

import android.content.Context;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 🔄 팜 월드 핫패치(OTA) — 앱을 다시 설치하지 않고, 앱 안에서 최신 웹 코드만 내려받아 바로 적용해요.
 *
 * 어떻게 동작하나:
 *  1) GitHub Pages 의 version.json 을 보고 지금 쓰는 버전(내장본 또는 이미 적용한 패치)보다 새 판인지 확인해요.
 *  2) patch-manifest.json(웹 코드 파일 목록 + 크기 + SHA-256)을 받아요.
 *  3) 파일마다 지금 가진 것과 해시가 같으면 건너뛰고, 달라진 것만 https 로 내려받아 임시 폴더에 모아요.
 *     (이미 적용한 패치가 있으면 그 위에 겹쳐 쌓아요 — 이전 패치의 변경이 사라지지 않게)
 *  4) 임시 폴더의 version.json 이 새 버전과 맞는지 확인한 뒤, 폴더 이름만 바꿔치기(atomic swap)해서 적용해요.
 *  5) 하나라도 실패하면 임시 폴더를 지우고 기존 상태 그대로 둬요(절대 반쯤 적용된 상태로 남기지 않아요).
 *
 * AssetServer 는 www_patch/ 를 먼저 보고, 거기에 없는 파일(손 인식 모델·큰 그림 등 30MB)은
 * APK 안의 assets/www/ 로 그대로 넘어가요. 그래서 바뀐 코드만 받으면 되고 용량이 작아요.
 */
public final class PatchManager {

    public static final String TAG = "FarmPatch";
    public static final String BASE_URL = "https://aa7230-max.github.io/farm-village/";
    private static final String MANIFEST_NAME = "patch-manifest.json";
    private static final String VERSION_NAME = "version.json";
    private static final int MAX_FILES = 4000;
    private static final long MAX_BYTES = 80L * 1024 * 1024;   // 통째로 받는 경우의 안전 한도

    /** 진행 상황을 JS 로 흘려보내는 통로(JSON 문자열 하나). */
    public interface Emit {
        void send(JSONObject event);
    }

    /** apply() 결과. */
    public static final class Result {
        public boolean ok = false;      // 실패 없이 끝났나
        public boolean updated = false; // 새 패치를 실제로 적용했나
        public boolean canceled = false;
        public boolean upToDate = false;
        public String version = "";     // 지금(또는 적용 후) 버전
        public String error = "";
        public String message = "";
        public int changed = 0;         // 내려받은 파일 수
        public int skipped = 0;         // 그대로 둔 파일 수
    }

    private final Context ctx;
    private final File patchDir;
    private final File tmpDir;
    private final File oldDir;
    private final AtomicBoolean busy = new AtomicBoolean(false);
    private volatile boolean canceled = false;

    public PatchManager(Context context) {
        this.ctx = context.getApplicationContext();
        File files = this.ctx.getFilesDir();
        this.patchDir = new File(files, "www_patch");
        this.tmpDir = new File(files, "www_patch_tmp");
        this.oldDir = new File(files, "www_patch_old");
        // 지난번에 중간에 꺼진 임시 폴더가 남아 있으면 치워요
        deleteTree(this.tmpDir);
        deleteTree(this.oldDir);
    }

    public File getPatchDir() {
        return patchDir;
    }

    public boolean isBusy() {
        return busy.get();
    }

    public void cancel() {
        canceled = true;
    }

    /** 패치가 적용돼 있나(내장본 대신 앱 저장소 파일을 쓰고 있나) */
    public boolean isPatched() {
        return patchDir.isDirectory() && new File(patchDir, VERSION_NAME).isFile();
    }

    /** APK 안에 담긴 원래 버전 */
    public String builtinVersion() {
        return versionOfAsset(VERSION_NAME);
    }

    /** 지금 실제로 화면에 쓰이는 버전(패치가 있으면 패치, 없으면 내장본) */
    public String activeVersion() {
        String p = versionOfFile(new File(patchDir, VERSION_NAME));
        if (p != null && p.length() > 0) return p;
        String b = builtinVersion();
        return b == null ? "" : b;
    }

    /** 앱 저장소에 적용된 패치 파일 하나(없으면 null) */
    public File patchFile(String rel) {
        if (!patchDir.isDirectory()) return null;
        File f = new File(patchDir, rel);
        return f.isFile() ? f : null;
    }

    // ───────────────────────── 버전 ─────────────────────────

    /** 서버의 최신 버전 문자열(인터넷이 없으면 null) */
    public String fetchLatestVersion() {
        try {
            String json = fetchText(BASE_URL + VERSION_NAME + "?t=" + System.currentTimeMillis(), 16 * 1024);
            JSONObject o = new JSONObject(json);
            return o.optString("version", "");
        } catch (Exception e) {
            Log.i(TAG, "최신 버전 확인 실패(무시): " + e);
            return null;
        }
    }

    private String versionOfAsset(String rel) {
        InputStream in = null;
        try {
            in = ctx.getAssets().open("www/" + rel);
            String json = readAll(in, 64 * 1024);
            return new JSONObject(json).optString("version", "");
        } catch (Exception e) {
            Log.w(TAG, "내장 version.json 을 못 읽었어요: " + e);
            return "";
        } finally {
            close(in);
        }
    }

    private static String versionOfFile(File f) {
        if (f == null || !f.isFile()) return null;
        InputStream in = null;
        try {
            in = new FileInputStream(f);
            String json = readAll(in, 64 * 1024);
            return new JSONObject(json).optString("version", "");
        } catch (Exception e) {
            return null;
        } finally {
            close(in);
        }
    }

    /** 2026.12.10.15 처럼 점으로 나뉜 버전 비교 (a > b 면 양수) */
    public static int cmpVersion(String a, String b) {
        String[] x = (a == null ? "" : a).split("[^0-9]+");
        String[] y = (b == null ? "" : b).split("[^0-9]+");
        int n = Math.max(x.length, y.length);
        for (int i = 0; i < n; i++) {
            int p = i < x.length && x[i].length() > 0 ? num(x[i]) : 0;
            int q = i < y.length && y[i].length() > 0 ? num(y[i]) : 0;
            if (p != q) return p > q ? 1 : -1;
        }
        return 0;
    }

    private static int num(String v) {
        try {
            return Integer.parseInt(v);
        } catch (Exception e) {
            return 0;
        }
    }

    // ───────────────────────── 적용 ─────────────────────────

    /**
     * 최신 패치가 있으면 내려받아 적용해요. (UI 스레드가 아닌 곳에서 불러 주세요)
     *
     * @param hintRemote 이미 확인해 둔 최신 버전(없으면 null → 여기서 다시 확인)
     */
    public Result apply(String hintRemote, Emit emit) {
        Result r = new Result();
        if (!busy.compareAndSet(false, true)) {
            r.error = "이미 패치를 받는 중이에요";
            return r;
        }
        canceled = false;
        long t0 = System.currentTimeMillis();
        try {
            r.version = activeVersion();
            emitJson(emit, state("checking", r.version, "새 패치가 있는지 확인하는 중...", 0));

            String remote = hintRemote != null && hintRemote.length() > 0 ? hintRemote : fetchLatestVersion();
            if (remote == null || remote.length() == 0) {
                r.error = "인터넷에 연결하지 못했어요";
                return r;
            }
            if (cmpVersion(remote, r.version) <= 0) {
                r.ok = true;
                r.upToDate = true;
                r.message = "이미 최신이에요 (" + r.version + ")";
                emitJson(emit, state("uptodate", r.version, r.message, 100));
                return r;
            }

            emitJson(emit, state("checking", remote, "패치 목록을 받는 중...", 3));
            String manifestText = fetchText(BASE_URL + MANIFEST_NAME + "?v=" + url(remote), 4 * 1024 * 1024);
            Manifest manifest = parseManifest(manifestText);
            List<Item> items = manifest.files;
            if (items.isEmpty()) throw new IOException("패치 목록이 비어 있어요");
            // 목록과 새 판 번호가 다르면(목록을 다시 만들지 않은 경우) 반쯤 섞인 코드를 만들지 않도록 멈춰요
            if (manifest.version == null || manifest.version.length() == 0
                    || cmpVersion(manifest.version, remote) != 0) {
                throw new IOException("패치 목록이 새 판(" + remote + ")과 맞지 않아요 (목록 " + manifest.version + ")");
            }
            ensureVersionFile(items);

            // 지금 가진 것 위에 덮어쓸 임시 폴더를 만들어요
            deleteTree(tmpDir);
            if (!tmpDir.mkdirs()) throw new IOException("임시 폴더를 만들지 못했어요");
            copyTree(patchDir, tmpDir);

            // 1단계 — 어떤 파일이 달라졌는지 세어요(내려받을 총 용량 계산)
            List<Item> todo = new ArrayList<>();
            long totalBytes = 0;
            for (Item it : items) {
                if (canceled) {
                    r.canceled = true;
                    r.error = "패치를 그만뒀어요";
                    emitJson(emit, state("canceled", r.version, r.error, 0));
                    return r;
                }
                File cur = new File(tmpDir, it.path);
                if (!cur.isFile()) cur = null;
                String have = cur != null ? sha256(cur) : sha256Asset("www/" + it.path);
                if (have != null && have.equalsIgnoreCase(it.sha)) {
                    r.skipped++;
                    continue;
                }
                if (cur == null) {
                    // 내장본과 같으면 굳이 패치 폴더에 또 담지 않아요
                    String base = sha256Asset("www/" + it.path);
                    if (base != null && base.equalsIgnoreCase(it.sha)) {
                        r.skipped++;
                        continue;
                    }
                }
                todo.add(it);
                totalBytes += Math.max(it.size, 0);
            }
            Log.i(TAG, "패치 준비 — 새로 받을 파일 " + todo.size() + "개 / " + totalBytes + "바이트, 그대로 " + r.skipped + "개");

            // 2단계 — 달라진 파일만 내려받아요
            long got = 0;
            final long[] lastEmit = {0L};
            for (Item it : todo) {
                if (canceled) {
                    r.canceled = true;
                    r.error = "패치를 그만뒀어요";
                    emitJson(emit, state("canceled", r.version, r.error, 0));
                    return r;
                }
                File dst = new File(tmpDir, it.path);
                File parent = dst.getParentFile();
                if (parent != null && !parent.isDirectory() && !parent.mkdirs()) {
                    throw new IOException("폴더를 만들지 못했어요: " + it.path);
                }
                final long base = got;
                final long total = Math.max(totalBytes, 1);
                final String name = it.path;
                download(BASE_URL + it.path + "?v=" + url(remote), dst, it.size, new Progress() {
                    @Override
                    public void onBytes(long n) {
                        long now = base + n;
                        int pct = 4 + (int) Math.min(89, now * 89 / total);
                        long ms = System.currentTimeMillis();
                        if (ms - lastEmit[0] < 220 && now < total) return;
                        lastEmit[0] = ms;
                        emitJson(emit, state("downloading", remote, "내려받는 중 · " + name, pct));
                    }
                });
                String gotSha = sha256(dst);
                if (it.sha != null && it.sha.length() > 0 && (gotSha == null || !gotSha.equalsIgnoreCase(it.sha))) {
                    throw new IOException("내려받은 파일이 손상됐어요: " + it.path);
                }
                got += dst.length();
                r.changed++;
                emitJson(emit, state("downloading", remote, "내려받는 중 · " + it.path, 4 + (int) Math.min(89, got * 89 / Math.max(totalBytes, 1))));
            }

            // 3단계 — 진짜 새 판인지 마지막으로 확인하고 바꿔치기해요
            emitJson(emit, state("applying", remote, "적용하는 중...", 94));
            String tmpVer = versionOfFile(new File(tmpDir, VERSION_NAME));
            if (tmpVer == null || cmpVersion(tmpVer, remote) != 0) {
                throw new IOException("패치 버전이 맞지 않아요 (" + tmpVer + " ≠ " + remote + ")");
            }

            deleteTree(oldDir);
            if (patchDir.isDirectory() && !patchDir.renameTo(oldDir)) {
                throw new IOException("기존 패치 폴더를 잠시 옮기지 못했어요");
            }
            if (!tmpDir.renameTo(patchDir)) {
                if (oldDir.isDirectory()) oldDir.renameTo(patchDir);   // 되돌리기
                throw new IOException("새 패치를 적용하지 못했어요");
            }
            deleteTree(oldDir);

            r.ok = true;
            r.updated = true;
            r.version = remote;
            r.message = "새 판 " + remote + " 적용 완료";
            emitJson(emit, state("done", remote, r.message, 100));
            Log.i(TAG, "패치 적용 완료 — " + r.version + " (" + (System.currentTimeMillis() - t0) + "ms, " + r.changed + "개 파일)");
            return r;
        } catch (Exception e) {
            if (canceled) {
                r.canceled = true;
                r.error = "패치를 그만뒀어요";
                emitJson(emit, state("canceled", r.version, r.error, 0));
                return r;
            }
            Log.w(TAG, "패치 실패: " + e);
            r.error = friendly(e);
            emitJson(emit, state("error", r.version, r.error, 0));
            return r;
        } finally {
            if (!r.ok) deleteTree(tmpDir);
            busy.set(false);
        }
    }

    /** 패치를 지우고 APK 안의 원래 웹 파일로 돌아가요. */
    public boolean clearPatch() {
        deleteTree(tmpDir);
        deleteTree(oldDir);
        if (!patchDir.exists()) return true;
        boolean ok = deleteTree(patchDir);
        Log.i(TAG, "패치 지움 " + (ok ? "완료 — 내장본으로 돌아가요" : "실패"));
        return ok;
    }

    // ───────────────────────── 패치 목록 ─────────────────────────

    private static final class Item {
        String path;
        long size;
        String sha;
    }

    private static final class Manifest {
        String version = "";
        final List<Item> files = new ArrayList<>();
    }

    private Manifest parseManifest(String text) throws IOException {
        Manifest out = new Manifest();
        List<Item> items = out.files;
        try {
            JSONObject root = new JSONObject(text);
            out.version = root.optString("version", "");
            JSONArray arr = root.optJSONArray("files");
            if (arr == null) throw new IOException("패치 목록 형식이 달라요");
            long sum = 0;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String p = o.optString("path", "");
                if (!safeRel(p)) {
                    Log.w(TAG, "위험한 경로는 건너뜁니다: " + p);
                    continue;
                }
                Item it = new Item();
                it.path = p;
                it.size = o.optLong("size", 0);
                it.sha = o.optString("sha256", "");
                out.files.add(it);
                sum += Math.max(it.size, 0);
                if (out.files.size() > MAX_FILES || sum > MAX_BYTES) {
                    throw new IOException("패치가 너무 커요 (" + sum + "바이트)");
                }
            }
        } catch (IOException e) {
            throw e;
        } catch (Exception e) {
            throw new IOException("패치 목록을 읽지 못했어요: " + e.getMessage());
        }
        return out;
    }

    /** version.json 은 패치의 '지금 버전' 표시라서 반드시 포함시켜요. */
    private void ensureVersionFile(List<Item> items) {
        for (Item it : items) if (VERSION_NAME.equals(it.path)) return;
        Item it = new Item();
        it.path = VERSION_NAME;
        it.size = 0;
        it.sha = "";
        items.add(it);
    }

    /** www 안의 상대 경로만 허용해요 ("..", 절대경로, 드라이브 문자, 역슬래시 금지) */
    private static boolean safeRel(String p) {
        if (p == null || p.length() == 0 || p.length() > 300) return false;
        if (p.startsWith("/") || p.indexOf('\\') >= 0 || p.indexOf(':') >= 0) return false;
        if (p.contains("..")) return false;
        for (String seg : p.split("/")) if (seg.length() == 0 || seg.equals(".")) return false;
        return true;
    }

    // ───────────────────────── 파일 도구 ─────────────────────────

    private interface Progress {
        void onBytes(long n);
    }

    private void download(String url, File dst, long expect, Progress p) throws IOException {
        File part = new File(dst.getPath() + ".part");
        HttpURLConnection c = null;
        InputStream in = null;
        OutputStream out = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setInstanceFollowRedirects(true);
            c.setRequestProperty("Cache-Control", "no-cache");
            c.setRequestProperty("User-Agent", "FarmWorld-Android");
            int code = c.getResponseCode();
            if (code != 200) throw new IOException("내려받기 실패(HTTP " + code + ") · " + url);
            int len = c.getContentLength();
            long total = len > 0 ? len : expect;
            in = c.getInputStream();
            out = new FileOutputStream(part);
            byte[] buf = new byte[64 * 1024];
            long n = 0;
            int k;
            while ((k = in.read(buf)) > 0) {
                if (canceled) throw new IOException("취소됨");
                out.write(buf, 0, k);
                n += k;
                if (p != null && total > 0) p.onBytes(n);
                if (n > MAX_BYTES) throw new IOException("파일이 너무 커요");
            }
            out.flush();
            out.close();
            out = null;
            if (expect > 0 && n != expect) {
                throw new IOException("받은 크기가 달라요 (" + n + " ≠ " + expect + ") · " + url);
            }
            if (part.exists() && !part.renameTo(dst)) {
                throw new IOException("파일을 저장하지 못했어요 · " + url);
            }
        } finally {
            close(in);
            close(out);
            if (c != null) c.disconnect();
            if (part.exists()) deleteTree(part);
        }
    }

    private String fetchText(String url, int max) throws IOException {
        HttpURLConnection c = null;
        InputStream in = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(15000);
            c.setReadTimeout(20000);
            c.setInstanceFollowRedirects(true);
            c.setRequestProperty("Cache-Control", "no-cache");
            c.setRequestProperty("User-Agent", "FarmWorld-Android");
            int code = c.getResponseCode();
            if (code != 200) throw new IOException("HTTP " + code + " · " + url);
            in = c.getInputStream();
            return readAll(in, max);
        } finally {
            close(in);
            if (c != null) c.disconnect();
        }
    }

    private static String readAll(InputStream in, int max) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream(4096);
        byte[] buf = new byte[16 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) {
            b.write(buf, 0, n);
            if (b.size() > max) throw new IOException("응답이 너무 커요");
        }
        return new String(b.toByteArray(), "UTF-8");
    }

    private static void copyTree(File from, File to) throws IOException {
        if (from == null || !from.isDirectory()) return;
        File[] list = from.listFiles();
        if (list == null) return;
        for (File f : list) {
            File d = new File(to, f.getName());
            if (f.isDirectory()) {
                if (!d.isDirectory() && !d.mkdirs()) throw new IOException("폴더 복사 실패: " + d);
                copyTree(f, d);
            } else if (f.isFile()) {
                copyFile(f, d);
            }
        }
    }

    private static void copyFile(File from, File to) throws IOException {
        InputStream in = null;
        OutputStream out = null;
        try {
            in = new FileInputStream(from);
            out = new FileOutputStream(to);
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        } finally {
            close(in);
            close(out);
        }
    }

    private static boolean deleteTree(File f) {
        if (f == null || !f.exists()) return true;
        if (f.isDirectory()) {
            File[] list = f.listFiles();
            if (list != null) for (File c : list) deleteTree(c);
        }
        return f.delete();
    }

    private String sha256Asset(String assetPath) {
        InputStream in = null;
        try {
            in = ctx.getAssets().open(assetPath);
            return sha256(in);
        } catch (Exception e) {
            return null;
        } finally {
            close(in);
        }
    }

    private static String sha256(File f) {
        InputStream in = null;
        try {
            in = new FileInputStream(f);
            return sha256(in);
        } catch (Exception e) {
            return null;
        } finally {
            close(in);
        }
    }

    private static String sha256(InputStream in) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
        byte[] d = md.digest();
        StringBuilder sb = new StringBuilder(d.length * 2);
        for (byte b : d) sb.append(String.format(Locale.US, "%02x", b & 0xff));
        return sb.toString();
    }

    private static void close(java.io.Closeable c) {
        if (c == null) return;
        try {
            c.close();
        } catch (Exception ignored) {
        }
    }

    private static String url(String v) {
        try {
            return java.net.URLEncoder.encode(v, "UTF-8");
        } catch (Exception e) {
            return "0";
        }
    }

    private static String friendly(Exception e) {
        String m = e.getMessage() == null ? e.toString() : e.getMessage();
        if (m.contains("HTTP 404")) return "서버에 아직 새 패치 파일이 없어요. 새 APK 로 받아 주세요.";
        if (m.contains("패치 목록")) return "앱에서 바로 패치할 수 없는 판이에요. 새 APK 를 받아 주세요. (" + m + ")";
        if (m.contains("UnknownHost") || m.contains("Unable to resolve") || m.contains("timed out") || m.contains("timeout")) {
            return "인터넷 연결을 확인해 주세요.";
        }
        return m;
    }

    /** 단계별 진행 상황을 같은 모양의 JSON 으로 만듭니다. */
    public static JSONObject state(String state, String version, String message, int pct) {
        JSONObject o = new JSONObject();
        try {
            o.put("state", state);
            o.put("version", version == null ? "" : version);
            o.put("message", message == null ? "" : message);
            o.put("pct", pct);
        } catch (Exception ignored) {
        }
        return o;
    }

    private static void emitJson(Emit emit, JSONObject o) {
        if (emit == null) return;
        try {
            emit.send(o);
        } catch (Exception ignored) {
        }
    }
}
