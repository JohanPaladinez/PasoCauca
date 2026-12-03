package co.pasoclinico.demo;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.UUID;

public final class PhotoProvider extends ContentProvider {
    static Uri create(Context context) throws IOException {
        File dir = new File(context.getCacheDir(), "captures");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Photo storage unavailable");
        File[] old = dir.listFiles(file -> file.lastModified() < System.currentTimeMillis() - 86_400_000L);
        if (old != null) for (File file : old) file.delete();
        File file = new File(dir, UUID.randomUUID() + ".jpg");
        if (!file.createNewFile()) throw new IOException("Photo storage unavailable");
        return Uri.parse("content://co.pasoclinico.demo.photos/" + file.getName());
    }

    private File file(Uri uri) throws FileNotFoundException {
        String name = uri.getLastPathSegment();
        if (name == null || !name.matches("[0-9a-f-]{36}\\.jpg") || uri.getPathSegments().size() != 1)
            throw new FileNotFoundException();
        File file = new File(new File(getContext().getCacheDir(), "captures"), name);
        if (!file.isFile()) throw new FileNotFoundException();
        return file;
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return "image/jpeg"; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.parseMode(mode));
    }
    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
        try {
            File photo = file(uri);
            String[] columns = projection != null ? projection : new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
            MatrixCursor result = new MatrixCursor(columns);
            Object[] values = new Object[columns.length];
            for (int i = 0; i < columns.length; i++) {
                if (OpenableColumns.DISPLAY_NAME.equals(columns[i])) values[i] = photo.getName();
                if (OpenableColumns.SIZE.equals(columns[i])) values[i] = photo.length();
            }
            result.addRow(values);
            return result;
        } catch (FileNotFoundException error) {
            return null;
        }
    }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
}
