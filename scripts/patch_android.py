"""يطبّق إعدادات ChronoSprint على مشروع أندرويد الذي أنشأه Capacitor.
- يضبط allowBackup و usesCleartextTraffic (دون تكرار الخاصية)
- يضيف الأذونات المطلوبة
- يضبط versionCode ويضيف إعدادات التوقيع
يُستعمل من سير GitHub Actions، ويُختبر محليا بـ tests/manifest.test.py
"""
import os
import re
import sys
import xml.etree.ElementTree as ET

ANDROID_NS = "http://schemas.android.com/apk/res/android"


def set_attr(tag_text, name, value):
    """يستبدل الخاصية إن وُجدت، أو يضيفها، دون تكرارها."""
    pattern = rf'\s{name}="[^"]*"'
    if re.search(pattern, tag_text):
        return re.sub(pattern, f' {name}="{value}"', tag_text, count=1)
    return tag_text.replace("<application", f'<application {name}="{value}"', 1)


def patch_manifest(xml_text):
    xml_text = re.sub(r'<application\b[^>]*>',
                      lambda m: set_attr(set_attr(m.group(0), "android:allowBackup", "false"),
                                         "android:usesCleartextTraffic", "false"),
                      xml_text, count=1)
    for perm in ("android.permission.CAMERA", "android.permission.RECORD_AUDIO"):
        if perm not in xml_text:
            xml_text = xml_text.replace(
                "<application", f'<uses-permission android:name="{perm}" />\n    <application', 1)
    # أندرويد 11+ يخفي خدمات الكلام ما لم تُعلن صراحة، وإلا يُعاد أن التعرف غير متوفر
    if "android.speech.RecognitionService" not in xml_text:
        queries = ('<queries>\n'
                   '        <intent>\n'
                   '            <action android:name="android.speech.RecognitionService" />\n'
                   '        </intent>\n'
                   '    </queries>\n    ')
        xml_text = xml_text.replace("<application", queries + "<application", 1)
    ET.fromstring(xml_text)  # يفشل هنا إن كان XML غير صالح
    return xml_text


def patch_gradle(gradle_text, version_code):
    gradle_text = re.sub(r"versionCode\s+\d+", f"versionCode {version_code}", gradle_text, count=1)
    signing = '''
def ksProps = new Properties()
def ksFile = rootProject.file("keystore.properties")
if (ksFile.exists()) { ksProps.load(new FileInputStream(ksFile)) }
android {
    signingConfigs {
        release {
            storeFile rootProject.file(ksProps['storeFile'])
            storePassword ksProps['storePassword']
            keyAlias ksProps['keyAlias']
            keyPassword ksProps['keyPassword']
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
        }
    }
}
'''
    return gradle_text + signing


if __name__ == "__main__":
    root = sys.argv[1] if len(sys.argv) > 1 else "android"
    version_code = os.environ.get("VERSION_CODE", "1")
    manifest = os.path.join(root, "app/src/main/AndroidManifest.xml")
    gradle = os.path.join(root, "app/build.gradle")
    with open(manifest, encoding="utf8") as f:
        new_manifest = patch_manifest(f.read())
    with open(manifest, "w", encoding="utf8") as f:
        f.write(new_manifest)
    with open(gradle, encoding="utf8") as f:
        new_gradle = patch_gradle(f.read(), version_code)
    with open(gradle, "w", encoding="utf8") as f:
        f.write(new_gradle)
    print("✔ تم تطبيق إعدادات ChronoSprint على", root)
