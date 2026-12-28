use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Sel};
use objc2::{MainThreadMarker, MainThreadOnly, sel};
use objc2_app_kit::{
    NSApplication, NSControlStateValueOff, NSControlStateValueOn, NSEventModifierFlags, NSMenu,
    NSMenuItem,
};
use objc2_foundation::NSString;
use objc2_web_kit::WKWebView;

use crate::text::Text;

struct Bar {
    menu: Retained<NSMenu>,
    mtm: MainThreadMarker,
}

struct Section {
    menu: Retained<NSMenu>,
    mtm: MainThreadMarker,
}

impl Bar {
    fn section(&self, title: &str) -> Section {
        let title = NSString::from_str(title);
        let holder = NSMenuItem::new(self.mtm);
        let menu = NSMenu::initWithTitle(NSMenu::alloc(self.mtm), &title);
        holder.setSubmenu(Some(&menu));
        self.menu.addItem(&holder);
        Section {
            menu,
            mtm: self.mtm,
        }
    }
}

impl Section {
    fn item(&self, title: &str, action: Sel, key: &str) -> Retained<NSMenuItem> {
        let item = unsafe {
            NSMenuItem::initWithTitle_action_keyEquivalent(
                NSMenuItem::alloc(self.mtm),
                &NSString::from_str(title),
                Some(action),
                &NSString::from_str(key),
            )
        };
        self.menu.addItem(&item);
        item
    }

    fn separator(&self) {
        self.menu.addItem(&NSMenuItem::separatorItem(self.mtm));
    }
}

pub fn show_state(item: &NSMenuItem, on: bool) {
    item.setState(if on {
        NSControlStateValueOn
    } else {
        NSControlStateValueOff
    });
}

pub fn install(app: &NSApplication, web_view: &WKWebView, text: &Text, on_top: bool) {
    let mtm = app.mtm();
    let bar = Bar {
        menu: NSMenu::new(mtm),
        mtm,
    };
    let command = NSEventModifierFlags::Command;
    let option = NSEventModifierFlags::Option;
    let control = NSEventModifierFlags::Control;
    let shift = NSEventModifierFlags::Shift;

    let main = bar.section("Forever Armory");
    main.item(text.about, sel!(orderFrontStandardAboutPanel:), "");
    main.separator();
    main.item(text.hide, sel!(hide:), "h");
    main.item(text.hide_others, sel!(hideOtherApplications:), "h")
        .setKeyEquivalentModifierMask(command | option);
    main.item(text.show_all, sel!(unhideAllApplications:), "");
    main.separator();
    main.item(text.quit, sel!(terminate:), "q");

    let edit = bar.section(text.edit);
    edit.item(text.undo, sel!(undo:), "z");
    edit.item(text.redo, sel!(redo:), "Z");
    edit.separator();
    edit.item(text.cut, sel!(cut:), "x");
    edit.item(text.copy, sel!(copy:), "c");
    edit.item(text.paste, sel!(paste:), "v");
    edit.item(text.select_all, sel!(selectAll:), "a");

    let view = bar.section(text.view);
    view.item(text.reload, sel!(reloadPage:), "r");
    view.separator();
    view.item(text.actual_size, sel!(zoomToActualSize:), "0");
    view.item(text.zoom_in, sel!(zoomIn:), "+");
    let unshifted_zoom_in = view.item(text.zoom_in, sel!(zoomIn:), "=");
    unshifted_zoom_in.setHidden(true);
    unshifted_zoom_in.setAllowsKeyEquivalentWhenHidden(true);
    view.item(text.zoom_out, sel!(zoomOut:), "-");
    view.separator();
    view.item(text.full_screen, sel!(toggleFullScreen:), "f")
        .setKeyEquivalentModifierMask(command | control);

    let history = bar.section(text.history);
    history
        .item(text.home, sel!(openHome:), "h")
        .setKeyEquivalentModifierMask(command | shift);
    history.separator();
    let history_target: &AnyObject = web_view;
    for (title, action, key) in [
        (text.back, sel!(goBack:), "["),
        (text.forward, sel!(goForward:), "]"),
    ] {
        unsafe {
            history
                .item(title, action, key)
                .setTarget(Some(history_target))
        };
    }

    let window = bar.section(text.window);
    show_state(
        &window.item(text.always_on_top, sel!(toggleAlwaysOnTop:), "t"),
        on_top,
    );
    window
        .item(text.show_or_hide, sel!(toggleWindow:), "a")
        .setKeyEquivalentModifierMask(command | option | control);
    window.separator();
    window.item(text.minimize, sel!(performMiniaturize:), "m");
    window.item(text.close, sel!(performClose:), "w");

    app.setMainMenu(Some(&bar.menu));
    app.setWindowsMenu(Some(&window.menu));
}
