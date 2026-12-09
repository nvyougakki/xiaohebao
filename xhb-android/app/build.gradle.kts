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
        versionName = "1.0.0"

        // uni-app x 运行时 AAR 内置 4 套 ABI 的 .so（合计约 95MB），手机只需 ARM。
        // 只保留 arm64-v8a：覆盖绝大多数现役机型，比保留两套 ARM 再省约 23MB。
        // 如需兼容 32 位老机型，改回 listOf("arm64-v8a", "armeabi-v7a")。
        ndk {
            abiFilters += listOf("arm64-v8a")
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

    packagingOptions {
        jniLibs {
            // 压缩 .so 可显著减小 APK（libuniappx.so 26.4MB -> 8.4MB），
            // 代价是安装时解压、安装变慢；若追求安装速度改回 false。
            useLegacyPackaging = true
        }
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