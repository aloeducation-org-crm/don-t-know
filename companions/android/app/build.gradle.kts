plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.alolabs.brahma"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.alolabs.brahma"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        release {
            // Owner builds a signed release locally; no debug keys committed.
            isMinifyEnabled = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

// Deliberately NO dependencies{} block: framework APIs only
// (android.app, HttpURLConnection, javax.crypto). This keeps the build
// reproducible with only the Android SDK present.
