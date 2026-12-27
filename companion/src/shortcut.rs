use std::ffi::c_void;
use std::ptr::null_mut;

use objc2::{MainThreadMarker, sel};
use objc2_app_kit::NSApplication;

const KEYBOARD_EVENT: u32 = u32::from_be_bytes(*b"keyb");
const HOT_KEY_PRESSED: u32 = 5;
const COMMAND: u32 = 1 << 8;
const OPTION: u32 = 1 << 11;
const CONTROL: u32 = 1 << 12;
const KEY_A: u32 = 0;

#[repr(C)]
struct EventType {
    class: u32,
    kind: u32,
}

#[repr(C)]
struct HotKeyId {
    signature: u32,
    id: u32,
}

type Handler = extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> i32;

#[link(name = "Carbon", kind = "framework")]
unsafe extern "C" {
    fn GetApplicationEventTarget() -> *mut c_void;
    fn InstallEventHandler(
        target: *mut c_void,
        handler: Handler,
        type_count: usize,
        types: *const EventType,
        user_data: *mut c_void,
        installed: *mut *mut c_void,
    ) -> i32;
    fn RegisterEventHotKey(
        key: u32,
        modifiers: u32,
        id: HotKeyId,
        target: *mut c_void,
        options: u32,
        registered: *mut *mut c_void,
    ) -> i32;
}

extern "C" fn toggle_window(_: *mut c_void, _: *mut c_void, _: *mut c_void) -> i32 {
    if let Some(mtm) = MainThreadMarker::new() {
        let app = NSApplication::sharedApplication(mtm);
        unsafe { app.sendAction_to_from(sel!(toggleWindow:), None, None) };
    }
    0
}

pub fn register(_: MainThreadMarker) {
    let pressed = EventType {
        class: KEYBOARD_EVENT,
        kind: HOT_KEY_PRESSED,
    };
    let id = HotKeyId {
        signature: u32::from_be_bytes(*b"FvAr"),
        id: 1,
    };
    let mut registered = null_mut();
    unsafe {
        let target = GetApplicationEventTarget();
        InstallEventHandler(target, toggle_window, 1, &pressed, null_mut(), null_mut());
        RegisterEventHotKey(
            KEY_A,
            CONTROL | OPTION | COMMAND,
            id,
            target,
            0,
            &mut registered,
        );
    }
}
