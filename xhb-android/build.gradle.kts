// Top-level build file where you can add configuration options common to all sub-projects/modules.
buildscript {
    repositories {
        maven { url = uri("https://maven.aliyun.com/repository/gradle-plugin") }
        maven { url = uri("https://maven.aliyun.com/repository/public") }
        maven { url = uri("https://maven.aliyun.com/repository/google") }
        google()
        mavenCentral()
        flatDir { dirs("plugins") }
    }
    dependencies {
        // uni-app x 的本地插件（非 Maven 发布）。必须显式放进 buildscript 类路径，
        // 否则子模块里 `id("io.dcloud.uts.kotlin")` 这种不带版本号的写法无法被解析。
        classpath(files("plugins/uts-kotlin-gradle-plugin-0.0.1.jar"))
        classpath(files("plugins/uts-kotlin-compiler-plugin-0.0.1.jar"))
        classpath(files("plugins/auto-register-gradle-plugin-1.0.0.jar"))
        // KSP 必须和上面几个插件处在同一个类加载器里，
        // 否则 io.dcloud.uts.auto-register 会报 "Type ...KspExtension not present"
        classpath("com.google.devtools.ksp:symbol-processing-gradle-plugin:2.3.11")
    }
}

plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.android.library) apply false
}
