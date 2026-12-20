#include <jni.h>
#include <cstdlib>
#include <cstring>

namespace node { int Start(int argc, char** argv); }

static void set_argument(JNIEnv* env, const char* name, jstring value) {
    const char* text = env->GetStringUTFChars(value, nullptr);
    if (text != nullptr) {
        setenv(name, text, 1);
        env->ReleaseStringUTFChars(value, text);
    }
}

extern "C" JNIEXPORT jint JNICALL
Java_com_rixu_android_MainActivity_runNode(JNIEnv* env, jclass, jstring script, jstring data,
                                           jstring token, jstring key, jstring ready, jstring cache) {
    setenv("RIXU_ANDROID", "1", 1);
    setenv("ASSISTANT_PORT", "0", 1);
    set_argument(env, "ASSISTANT_DATA", data);
    set_argument(env, "RIXU_ANDROID_TOKEN", token);
    set_argument(env, "RIXU_DEVICE_KEY", key);
    set_argument(env, "RIXU_ANDROID_READY", ready);
    set_argument(env, "TMPDIR", cache);
    const char* path = env->GetStringUTFChars(script, nullptr);
    if (path == nullptr) return 1;
    const char name[] = "node";
    const char no_window[] = "--no-window";
    const size_t length = strlen(path) + 1;
    char* buffer = static_cast<char*>(malloc(sizeof(name) + length + sizeof(no_window)));
    if (buffer == nullptr) { env->ReleaseStringUTFChars(script, path); return 1; }
    char* entry = buffer + sizeof(name);
    char* argument = entry + length;
    memcpy(buffer, name, sizeof(name));
    memcpy(entry, path, length);
    memcpy(argument, no_window, sizeof(no_window));
    env->ReleaseStringUTFChars(script, path);
    char* argv[] = {buffer, entry, argument, nullptr};
    const int result = node::Start(3, argv);
    free(buffer);
    return result;
}
