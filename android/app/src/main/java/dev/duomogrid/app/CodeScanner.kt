package dev.duomogrid.app

import android.app.Activity
import com.google.mlkit.common.MlKitException
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning

/**
 * Google's code scanner, for QR codes only. The camera belongs to Play services, so the app needs no permission.
 * What was read goes to [Setup] and nowhere else; nothing here logs.
 */
internal fun scanCode(activity: Activity, setup: Setup) {
    try {
        val options = GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build()
        GmsBarcodeScanning.getClient(activity, options).startScan()
            .addOnSuccessListener { setup.scanned(it.rawValue.orEmpty()) }
            .addOnFailureListener {
                // Leaving the scanner is no failure.
                if ((it as? MlKitException)?.errorCode != MlKitException.CODE_SCANNER_CANCELLED) setup.noScanner()
            }
    } catch (e: Exception) {
        setup.noScanner()
    }
}
