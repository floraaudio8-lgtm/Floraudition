package com.mobiledaw.studio;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.database.Cursor;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import org.json.JSONArray;
import org.json.JSONObject;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Contenedor nativo: muestra la interfaz y el motor de audio (carpeta www) en un WebView a pantalla completa. */
public class MainActivity extends Activity {

    private static final int REQ_FILE = 7;
    private static final int REQ_SAVE = 8;
    private static final int REQ_ROOT = 9;
    private byte[] pendingSave;
    private String incomingName;
    private byte[] incomingBytes;
    private static final int BG = Color.parseColor("#14171B");

    private WebView web;
    private ValueCallback<Uri[]> chooser;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BG);

        web = new WebView(this);
        web.setBackgroundColor(BG);
        root.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        // Evita que la interfaz quede debajo de las barras del sistema / teclado
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int l, t, r, b;
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                l = i.left; t = i.top; r = i.right; b = i.bottom;
            } else {
                l = insets.getSystemWindowInsetLeft();
                t = insets.getSystemWindowInsetTop();
                r = insets.getSystemWindowInsetRight();
                b = insets.getSystemWindowInsetBottom();
            }
            v.setPadding(l, t, r, b);
            return insets;
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);                    // localStorage: guarda el proyecto
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setBuiltInZoomControls(false);
        s.setSupportZoom(false);

        // Puente para guardar el proyecto (.FEP) con el selector de guardado del sistema
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void saveFile(String name, String base64) {
                final byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                runOnUiThread(() -> {
                    pendingSave = bytes;
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("application/octet-stream");
                    i.putExtra(Intent.EXTRA_TITLE, name);
                    try {
                        startActivityForResult(i, REQ_SAVE);
                    } catch (Exception e) {
                        pendingSave = null;
                        Toast.makeText(MainActivity.this, "No se pudo abrir el selector de archivos", Toast.LENGTH_LONG).show();
                    }
                });
            }
        }, "AndroidBridge");

        web.addJavascriptInterface(new Object() {
            // Archivo .FEP recibido desde el explorador: "nombre\nbase64", o "" si no hay
            @JavascriptInterface
            public String takeIncoming() {
                if (incomingBytes == null) return "";
                String r = incomingName + "\n" + Base64.encodeToString(incomingBytes, Base64.NO_WRAP);
                incomingBytes = null; incomingName = null;
                return r;
            }
        }, "AndroidIncoming");

        // Carpeta de trabajo del usuario (Storage Access Framework): elegir/crear, listar, crear carpetas, leer y escribir
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void pickRoot() {
                runOnUiThread(() -> {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
                    try {
                        startActivityForResult(i, REQ_ROOT);
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "No se pudo abrir el selector de carpetas", Toast.LENGTH_LONG).show();
                    }
                });
            }

            /** {"id":..., "name":...} de la carpeta elegida, o "" si no hay (o se perdió el permiso) */
            @JavascriptInterface
            public String getRoot() {
                Uri tree = rootTree();
                if (tree == null) return "";
                try {
                    String id = DocumentsContract.getTreeDocumentId(tree);
                    String name = docName(tree, id);
                    if (name == null) return "";
                    JSONObject o = new JSONObject();
                    o.put("id", id);
                    o.put("name", name);
                    return o.toString();
                } catch (Exception e) {
                    return "";
                }
            }

            /** JSON [{id,name,dir,size}] de una carpeta, o "ERR" */
            @JavascriptInterface
            public String listDir(String docId) {
                Uri tree = rootTree();
                if (tree == null) return "ERR";
                JSONArray arr = new JSONArray();
                Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
                try (Cursor c = getContentResolver().query(kids, new String[]{
                        DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                        DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE}, null, null, null)) {
                    if (c == null) return "ERR";
                    while (c.moveToNext()) {
                        JSONObject o = new JSONObject();
                        o.put("id", c.getString(0));
                        o.put("name", c.getString(1));
                        o.put("dir", DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(2)));
                        o.put("size", c.isNull(3) ? 0 : c.getLong(3));
                        arr.put(o);
                    }
                    return arr.toString();
                } catch (Exception e) {
                    return "ERR";
                }
            }

            /** devuelve el id de la carpeta creada (o la existente), o "" */
            @JavascriptInterface
            public String createFolder(String parentId, String name) {
                Uri tree = rootTree();
                if (tree == null) return "";
                try {
                    String ex = findChild(tree, parentId, name);
                    if (ex != null) return ex;
                    Uri n = DocumentsContract.createDocument(getContentResolver(),
                            DocumentsContract.buildDocumentUriUsingTree(tree, parentId),
                            DocumentsContract.Document.MIME_TYPE_DIR, name);
                    return n == null ? "" : DocumentsContract.getDocumentId(n);
                } catch (Exception e) {
                    return "";
                }
            }

            /** crea o reemplaza un archivo; devuelve su id o "" */
            @JavascriptInterface
            public String writeFile(String parentId, String name, String base64) {
                Uri tree = rootTree();
                if (tree == null) return "";
                try {
                    byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                    String id = findChild(tree, parentId, name);
                    Uri target;
                    if (id != null) {
                        target = DocumentsContract.buildDocumentUriUsingTree(tree, id);
                    } else {
                        target = DocumentsContract.createDocument(getContentResolver(),
                                DocumentsContract.buildDocumentUriUsingTree(tree, parentId), "application/octet-stream", name);
                        if (target == null) return "";
                    }
                    try (OutputStream out = getContentResolver().openOutputStream(target, "wt")) {
                        if (out == null) return "";
                        out.write(bytes);
                    }
                    return DocumentsContract.getDocumentId(target);
                } catch (Exception e) {
                    return "";
                }
            }

            /** descarga url a la carpeta parentId (en segundo plano); avisa con window.onDownloaded(ok,msg) */
            @JavascriptInterface
            public void downloadFile(final String url, final String parentId, final String name) {
                new Thread(() -> {
                    String msg = "";
                    boolean ok = false;
                    try {
                        Uri tree = rootTree();
                        if (tree == null) throw new Exception("Sin carpeta");
                        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                        c.setInstanceFollowRedirects(true);
                        c.setConnectTimeout(15000); c.setReadTimeout(30000);
                        if (c.getResponseCode() / 100 != 2) throw new Exception("HTTP " + c.getResponseCode());
                        String id = findChild(tree, parentId, name);
                        Uri target = id != null ? DocumentsContract.buildDocumentUriUsingTree(tree, id)
                                : DocumentsContract.createDocument(getContentResolver(),
                                    DocumentsContract.buildDocumentUriUsingTree(tree, parentId), "application/octet-stream", name);
                        if (target == null) throw new Exception("No se pudo crear el archivo");
                        try (InputStream in = c.getInputStream();
                             OutputStream out = getContentResolver().openOutputStream(target, "wt")) {
                            byte[] buf = new byte[32768]; int n;
                            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                        }
                        ok = true; msg = name;
                    } catch (Exception e) { msg = String.valueOf(e.getMessage()); }
                    final String fm = msg.replace("\\", "/").replace("'", " "); final boolean fo = ok;
                    runOnUiThread(() -> web.evaluateJavascript("window.onDownloaded&&window.onDownloaded(" + fo + ",'" + fm + "')", null));
                }).start();
            }

            /** contenido en base64, o "" */
            @JavascriptInterface
            public String readFile(String docId) {
                Uri tree = rootTree();
                if (tree == null) return "";
                try (InputStream in = getContentResolver().openInputStream(DocumentsContract.buildDocumentUriUsingTree(tree, docId))) {
                    if (in == null) return "";
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[16384];
                    int n, total = 0;
                    while ((n = in.read(buf)) > 0) {
                        total += n;
                        if (total > 64 * 1024 * 1024) return "";
                        out.write(buf, 0, n);
                    }
                    return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                } catch (Exception e) {
                    return "";
                }
            }
        }, "AndroidFiles");

        web.setWebChromeClient(new WebChromeClient() {
            // Selector de archivos para cargar .sf2
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(i, "Elegir archivo"), REQ_FILE);
                } catch (Exception e) {
                    chooser = null;
                    cb.onReceiveValue(null);
                    return false;
                }
                return true;
            }
        });

        readIncoming(getIntent());
        if (state == null) {
            web.loadUrl("file:///android_asset/index.html");
        } else {
            web.restoreState(state);
        }
    }

    private Uri rootTree() {
        String s = getSharedPreferences("flora", MODE_PRIVATE).getString("root", null);
        return s == null ? null : Uri.parse(s);
    }

    private String docName(Uri tree, String docId) {
        try (Cursor c = getContentResolver().query(DocumentsContract.buildDocumentUriUsingTree(tree, docId),
                new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) { }
        return null;
    }

    private String findChild(Uri tree, String parentId, String name) {
        Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
        try (Cursor c = getContentResolver().query(kids, new String[]{
                DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            if (c != null) while (c.moveToNext()) if (name.equals(c.getString(1))) return c.getString(0);
        } catch (Exception ignored) { }
        return null;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (readIncoming(intent)) web.evaluateJavascript("window.checkIncoming&&window.checkIncoming()", null);
    }

    /** Lee el archivo de un intent VIEW (abrir .FEP desde el explorador de archivos). */
    private boolean readIncoming(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction()) || intent.getData() == null) return false;
        Uri uri = intent.getData();
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            if (in == null) return false;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n, total = 0;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > 64 * 1024 * 1024) return false;
                out.write(buf, 0, n);
            }
            String name = "proyecto.FEP";
            try (Cursor c = getContentResolver().query(uri, null, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    int ix = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (ix >= 0 && c.getString(ix) != null) name = c.getString(ix);
                }
            } catch (Exception ignored) { }
            incomingBytes = out.toByteArray();
            incomingName = name;
            return true;
        } catch (Exception e) {
            Toast.makeText(this, "No se pudo abrir el archivo", Toast.LENGTH_LONG).show();
            return false;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (chooser != null) {
                Uri[] result = null;
                if (resultCode == RESULT_OK && data != null) {
                    result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                }
                chooser.onReceiveValue(result);
                chooser = null;
            }
            return;
        }
        if (requestCode == REQ_ROOT) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                Uri u = data.getData();
                try {
                    getContentResolver().takePersistableUriPermission(u,
                            Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                } catch (Exception ignored) { }
                getSharedPreferences("flora", MODE_PRIVATE).edit().putString("root", u.toString()).apply();
                web.evaluateJavascript("window.onRootPicked&&window.onRootPicked()", null);
            }
            return;
        }
        if (requestCode == REQ_SAVE) {
            byte[] bytes = pendingSave;
            pendingSave = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null && bytes != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                    out.write(bytes);
                    Toast.makeText(this, "Proyecto guardado", Toast.LENGTH_SHORT).show();
                } catch (Exception e) {
                    Toast.makeText(this, "No se pudo guardar el archivo", Toast.LENGTH_LONG).show();
                }
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        // La interfaz cierra primero hojas, paneles y diálogos; si no hay nada abierto, sale.
        web.evaluateJavascript("window.onAndroidBack ? window.onAndroidBack() : false", value -> {
            if (!"true".equals(value)) finish();
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
        }
        super.onDestroy();
    }
}
