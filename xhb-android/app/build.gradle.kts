plugins {
    alias(libs.plugins.android.application)
}

android {
    namespace = "com.heyu.xiaohebao"
    compileSdk {
        version = release(37)
    }

    defaultConfig {
        applicationId = "com.heyu.xiaohebao"
        minSdk = 24
        targetSdk = 37
        versionCode = 1
        versionName = "1.0"

        // uni-app x 运行时 AAR 内置 4 套 ABI 的 .so（合计约 95MB），手机只需 ARM。
        // 这里保留 arm64-v8a 和 armeabi-v7a，去掉 x86/x86_64 模拟器库约省 38MB。
        // 若只面向 64 位机型，可改成 listOf("arm64-v8a")，再省约 23MB。
        ndk {
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            optimization {
                enable = true
                packageScope = setOf("androidx.**", "kotlin.**", "kotlinx.**")
            }
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
}

dependencies {
    implementation(project(":uniappx"))
    implementation(fileTree(mapOf("dir" to "../uniappx/libs", "include" to listOf("*.aar"))))

    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.core.ktx)
    implementation(libs.material)
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(libs.androidx.junit)
}