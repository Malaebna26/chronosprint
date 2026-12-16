"""اختبار تحويل AndroidManifest: يتأكد أن الخاصيات لا تتكرر وأن XML يبقى صالحا."""
import os
import sys
import unittest
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
from patch_android import patch_manifest, patch_gradle  # noqa: E402

# قالب يشبه ما ينتجه Capacitor 7 (يحتوي allowBackup="true" أصلا)
TEMPLATE = '''<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/AppTheme">
        <activity android:name=".MainActivity" />
    </application>
    <uses-permission android:name="android.permission.INTERNET" />
</manifest>
'''


class ManifestTests(unittest.TestCase):
    def test_result_is_valid_xml(self):
        out = patch_manifest(TEMPLATE)
        ET.fromstring(out)  # لا يرفع استثناء

    def test_allow_backup_not_duplicated(self):
        out = patch_manifest(TEMPLATE)
        self.assertEqual(out.count("android:allowBackup="), 1)
        self.assertIn('android:allowBackup="false"', out)

    def test_cleartext_disabled_and_permissions_added(self):
        out = patch_manifest(TEMPLATE)
        self.assertIn('android:usesCleartextTraffic="false"', out)
        self.assertIn("android.permission.CAMERA", out)
        self.assertIn("android.permission.RECORD_AUDIO", out)

    def test_speech_service_visible_on_android_11_plus(self):
        out = patch_manifest(TEMPLATE)
        self.assertIn("android.speech.RecognitionService", out)
        ET.fromstring(out)

    def test_idempotent(self):
        once = patch_manifest(TEMPLATE)
        twice = patch_manifest(once)
        self.assertEqual(once.count("android.permission.CAMERA"), 1)
        self.assertEqual(twice.count("android:allowBackup="), 1)

    def test_gradle_version_and_signing(self):
        g = patch_gradle('android {\n    defaultConfig {\n        versionCode 1\n    }\n}\n', 7)
        self.assertIn("versionCode 7", g)
        self.assertIn("signingConfigs", g)
        self.assertNotIn("versionCode 1\n", g)


if __name__ == "__main__":
    unittest.main()
