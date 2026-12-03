import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Server URL and token come from the gitignored local.properties. They are never committed.
val local = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
fun quoted(s: String) = "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\""

// The repo's unchanged extension/extract.js, copied in at build time. There is no second parser.
val extractJs = rootProject.file("../../extension/extract.js")
val generatedAssets = layout.buildDirectory.dir("generated/duomoAssets")
val copyExtract by tasks.registering(Copy::class) {
    from(extractJs)
    into(generatedAssets)
}

android {
    namespace = "dev.duomogrid.spike"
    compileSdk = 35

    defaultConfig {
        applicationId = "dev.duomogrid.spike"
        minSdk = 29
        targetSdk = 35
        versionCode = 1
        versionName = "0.0.1-spike"
        buildConfigField("String", "DUOMO_SERVER", quoted(local.getProperty("duomo.server", "http://10.0.2.2:3110")))
        buildConfigField("String", "DUOMO_TOKEN", quoted(local.getProperty("duomo.token", "")))
    }
    buildFeatures { buildConfig = true }
    sourceSets["main"].assets.srcDir(generatedAssets)
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

tasks.named("preBuild") { dependsOn(copyExtract) }
