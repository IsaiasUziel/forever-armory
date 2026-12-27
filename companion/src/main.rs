#![cfg(target_os = "macos")]

mod companion;
mod menu;
mod navigation;
mod settings;
mod shortcut;
mod text;
mod unreachable;

use objc2::MainThreadMarker;
use objc2::runtime::ProtocolObject;
use objc2_app_kit::NSApplication;

fn main() {
    let mtm = MainThreadMarker::new().expect("main runs on the main thread");
    let app = NSApplication::sharedApplication(mtm);
    let companion = companion::Companion::new(mtm);
    app.setDelegate(Some(ProtocolObject::from_ref(&*companion)));
    app.run();
}
