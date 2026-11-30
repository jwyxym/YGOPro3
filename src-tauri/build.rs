fn main() {
	if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("android") {
		println!("cargo:rustc-link-arg=-Wl,-z,nostart-stop-gc");
	}
	tauri_build::build();
}
