plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The repo's unchanged extension/extract.js, copied into the assets before every build. There is no second
// parser. The copy is gitignored; `make android-sync` runs the same copy, and CI fails if the two differ.
val copyExtract by tasks.registering(Copy::class) {
    from(rootProject.file("../extension/extract.js"))
    into(layout.projectDirectory.dir("src/main/assets"))
}

android {
    namespace = "dev.duomogrid.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "dev.duomogrid.app"
        minSdk = 29
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    // The instrumented fixture test reads the same saved exposés the Vitest suite uses.
    sourceSets["androidTest"].assets.srcDir(rootProject.file("../test/extension/fixtures"))

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    lint {
        abortOnError = true
        warningsAsErrors = false
        // A sideloaded household app: a newer target SDK or library is a choice, not a build failure.
        disable += setOf("OldTargetApi", "GradleDependency", "NewerVersionAvailable")
    }
}

tasks.named("preBuild") { dependsOn(copyExtract) }

dependencies {
    implementation("androidx.security:security-crypto:1.1.0")
    implementation("androidx.webkit:webkit:1.12.1")

    testImplementation("junit:junit:4.13.2")
    // android.jar's org.json is a stub that throws in JVM unit tests.
    testImplementation("org.json:json:20240303")

    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
}
