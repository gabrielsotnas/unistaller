fn main() {
    let mut attrs = tauri_build::Attributes::new();
    // Release builds always run elevated: removing Program Files leftovers,
    // cleaning Windows caches and optimizing drives all need administrator.
    if std::env::var("PROFILE").as_deref() == Ok("release") {
        attrs = attrs.windows_attributes(
            tauri_build::WindowsAttributes::new().app_manifest(include_str!("admin.manifest")),
        );
    }
    tauri_build::try_build(attrs).expect("failed to run build script");
}
