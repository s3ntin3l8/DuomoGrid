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

// Release signing comes only from the environment. There is deliberately no fallback to the debug key: its
// password is public, so anyone could publish an "update" that Android would accept over such an APK.
val signingVariables = listOf("KEYSTORE_FILE", "KEYSTORE_PASSWORD", "KEY_ALIAS", "KEY_PASSWORD")
val signingEnv = signingVariables.associateWith { name -> System.getenv(name)?.takeIf { it.isNotBlank() } }

android {
    namespace = "dev.duomogrid.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "dev.duomogrid.app"
        minSdk = 29
        targetSdk = 35
        // Release builds pass both from the tag (`-PappVersionName=v0.1.8 -PappVersionCode=108`).
        versionCode = providers.gradleProperty("appVersionCode").orNull?.toInt() ?: 1
        versionName = providers.gradleProperty("appVersionName").orNull?.removePrefix("v") ?: "0.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        create("release") {
            storeFile = signingEnv["KEYSTORE_FILE"]?.let { file(it) }
            storePassword = signingEnv["KEYSTORE_PASSWORD"]
            keyAlias = signingEnv["KEY_ALIAS"]
            keyPassword = signingEnv["KEY_PASSWORD"]
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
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
        // The app is in English and German: a text without its German one, or written into a layout, fails the build.
        error += setOf("MissingTranslation", "HardcodedText")
        // A sideloaded household app: a newer target SDK or library is a choice, not a build failure.
        disable += setOf("OldTargetApi", "GradleDependency", "NewerVersionAvailable")
    }
}

tasks.named("preBuild") { dependsOn(copyExtract) }

// Checked when a release build runs, not at configuration time: debug builds, lint and tests need no secrets.
tasks.matching { it.name == "preReleaseBuild" }.configureEach {
    doFirst {
        val missing = signingEnv.filterValues { it == null }.keys
        if (missing.isNotEmpty()) {
            throw GradleException("Release signing needs these environment variables: ${missing.joinToString()}")
        }
    }
}

dependencies {
    implementation("androidx.core:core:1.15.0")
    implementation("androidx.security:security-crypto:1.1.0")
    implementation("androidx.webkit:webkit:1.12.1")
    // The scanner for the desk's "Connect a phone" code. Its camera runs in Play services.
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")

    testImplementation("junit:junit:4.13.2")
    // android.jar's org.json is a stub that throws in JVM unit tests.
    testImplementation("org.json:json:20240303")

    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
}
