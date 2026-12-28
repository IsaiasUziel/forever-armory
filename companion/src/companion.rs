use std::cell::{OnceCell, RefCell};

use block2::DynBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, ProtocolObject};
use objc2::{DefinedClass, MainThreadMarker, MainThreadOnly, define_class, msg_send, sel};
use objc2_app_kit::{
    NSAppearance, NSAppearanceCustomization, NSAppearanceNameDarkAqua, NSApplication,
    NSApplicationDelegate, NSAutoresizingMaskOptions, NSBackingStoreType, NSColor,
    NSFloatingWindowLevel, NSMenuItem, NSMenuItemValidation, NSNormalWindowLevel, NSPanel, NSView,
    NSWindow, NSWindowCollectionBehavior, NSWindowDelegate, NSWindowOcclusionState,
    NSWindowStyleMask, NSWorkspace,
};
use objc2_foundation::{
    NSError, NSNotification, NSObject, NSObjectProtocol, NSPoint, NSRect, NSSize, NSString, NSURL,
    NSURLErrorCancelled, NSURLRequest, NSURLRequestCachePolicy, ns_string,
};
use objc2_web_kit::{
    WKNavigation, WKNavigationAction, WKNavigationActionPolicy, WKNavigationDelegate, WKWebView,
    WKWebViewConfiguration,
};

use crate::navigation::{Destination, allows_embedded, destination, home, opening_page};
use crate::settings::Settings;
use crate::text::system_text;
use crate::unreachable::Unreachable;
use crate::{menu, shortcut};

const APP_NAME: &str = "Forever Armory";
const FRAME_LOAD_INTERRUPTED: isize = 102;
const LOAD_TIMEOUT_SECONDS: f64 = 15.0;
const ZOOM_STEP: f64 = 1.1;

struct Views {
    window: Retained<NSWindow>,
    web_view: Retained<WKWebView>,
    unreachable: Unreachable,
}

pub struct State {
    settings: Settings,
    views: OnceCell<Views>,
    requested_page: RefCell<Retained<NSURL>>,
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = State]
    pub struct Companion;

    unsafe impl NSObjectProtocol for Companion {}

    unsafe impl NSApplicationDelegate for Companion {
        #[unsafe(method(applicationDidFinishLaunching:))]
        fn did_finish_launching(&self, _: &NSNotification) {
            self.open_window();
            shortcut::register(self.mtm());
        }

        #[unsafe(method(applicationDidResignActive:))]
        fn did_resign_active(&self, _: &NSNotification) {
            self.remember_page();
        }

        #[unsafe(method(applicationWillTerminate:))]
        fn will_terminate(&self, _: &NSNotification) {
            self.remember_page();
        }
    }

    unsafe impl NSMenuItemValidation for Companion {
        #[unsafe(method(validateMenuItem:))]
        fn validate_menu_item(&self, item: &NSMenuItem) -> bool {
            let full_screen = self
                .views()
                .window
                .styleMask()
                .contains(NSWindowStyleMask::FullScreen);
            item.action() != Some(sel!(toggleAlwaysOnTop:)) || !full_screen
        }
    }

    unsafe impl NSWindowDelegate for Companion {
        #[unsafe(method(windowDidBecomeKey:))]
        fn did_become_key(&self, _: &NSNotification) {
            NSApplication::sharedApplication(self.mtm()).activate();
        }

        #[unsafe(method(windowWillClose:))]
        fn will_close(&self, _: &NSNotification) {
            NSApplication::sharedApplication(self.mtm()).terminate(None);
        }
    }

    unsafe impl WKNavigationDelegate for Companion {
        #[unsafe(method(webView:decidePolicyForNavigationAction:decisionHandler:))]
        fn decide_policy(
            &self,
            _: &WKWebView,
            action: &WKNavigationAction,
            decide: &DynBlock<dyn Fn(WKNavigationActionPolicy)>,
        ) {
            decide.call((self.policy_for(action),));
        }

        #[unsafe(method(webView:didCommitNavigation:))]
        fn did_commit(&self, web_view: &WKWebView, _: Option<&WKNavigation>) {
            let views = self.views();
            views.window.setTitle(&window_title(web_view));
            if web_view.isHidden() {
                views.unreachable.hide();
                web_view.setHidden(false);
                views.window.makeFirstResponder(Some(web_view));
            }
        }

        #[unsafe(method(webView:didFailProvisionalNavigation:withError:))]
        fn did_fail(&self, web_view: &WKWebView, _: Option<&WKNavigation>, error: &NSError) {
            let code = error.code();
            let page_still_shown = code == FRAME_LOAD_INTERRUPTED && !web_view.isHidden();
            if code != NSURLErrorCancelled && !page_still_shown {
                web_view.setHidden(true);
                self.views().unreachable.show();
            }
        }
    }

    impl Companion {
        #[unsafe(method(reloadPage:))]
        fn reload_page(&self, _: Option<&AnyObject>) {
            let views = self.views();
            if views.web_view.isHidden() {
                views.unreachable.retrying();
                self.load_requested_page();
            } else {
                unsafe { views.web_view.reload() };
            }
        }

        #[unsafe(method(openHome:))]
        fn open_home(&self, _: Option<&AnyObject>) {
            self.ivars().requested_page.replace(home());
            self.load_requested_page();
        }

        #[unsafe(method(zoomToActualSize:))]
        fn zoom_to_actual_size(&self, _: Option<&AnyObject>) {
            self.zoom_to(1.0);
        }

        #[unsafe(method(zoomIn:))]
        fn zoom_in(&self, _: Option<&AnyObject>) {
            self.zoom_to(self.ivars().settings.zoom() * ZOOM_STEP);
        }

        #[unsafe(method(zoomOut:))]
        fn zoom_out(&self, _: Option<&AnyObject>) {
            self.zoom_to(self.ivars().settings.zoom() / ZOOM_STEP);
        }

        #[unsafe(method(toggleAlwaysOnTop:))]
        fn toggle_always_on_top(&self, item: &NSMenuItem) {
            let settings = &self.ivars().settings;
            let on = !settings.always_on_top();
            settings.save_always_on_top(on);
            menu::show_state(item, on);
            let window = &self.views().window;
            keep_on_top(window, on);
            window.makeKeyAndOrderFront(None);
        }

        #[unsafe(method(toggleWindow:))]
        fn toggle_window(&self, _: Option<&AnyObject>) {
            let app = NSApplication::sharedApplication(self.mtm());
            let window = &self.views().window;
            let in_sight = !app.isHidden()
                && window
                    .occlusionState()
                    .contains(NSWindowOcclusionState::Visible);
            if in_sight && (app.isActive() || self.ivars().settings.always_on_top()) {
                app.hide(None);
                return;
            }
            app.unhide(None);
            app.activate();
            if window.isMiniaturized() {
                window.deminiaturize(None);
            }
            window.makeKeyAndOrderFront(None);
        }
    }
);

define_class!(
    #[unsafe(super(NSPanel))]
    #[thread_kind = MainThreadOnly]
    struct ArmoryWindow;

    impl ArmoryWindow {
        #[unsafe(method(canBecomeKeyWindow))]
        fn can_become_key(&self) -> bool {
            true
        }

        #[unsafe(method(canBecomeMainWindow))]
        fn can_become_main(&self) -> bool {
            true
        }

        #[unsafe(method(cancelOperation:))]
        fn cancel_operation(&self, _: Option<&AnyObject>) {}
    }
);

impl Companion {
    pub fn new(mtm: MainThreadMarker) -> Retained<Self> {
        let settings = Settings::open();
        let requested_page = RefCell::new(opening_page(settings.last_page().as_deref()));
        let this = Self::alloc(mtm).set_ivars(State {
            settings,
            views: OnceCell::new(),
            requested_page,
        });
        unsafe { msg_send![super(this), init] }
    }

    fn views(&self) -> &Views {
        self.ivars()
            .views
            .get()
            .expect("the window opens before anything uses it")
    }

    fn open_window(&self) {
        let mtm = self.mtm();
        let settings = &self.ivars().settings;
        let text = system_text();
        let always_on_top = settings.always_on_top();

        let window = new_window(mtm);
        window.setDelegate(Some(ProtocolObject::from_ref(self)));
        let content = window
            .contentView()
            .expect("a new window has a content view");
        let web_view = new_web_view(&content, mtm);
        unsafe {
            web_view.setNavigationDelegate(Some(ProtocolObject::from_ref(self)));
            web_view.setPageZoom(settings.zoom());
        }
        let unreachable = Unreachable::new(&content, self, text, mtm);

        keep_on_top(&window, always_on_top);
        let views = self.ivars().views.get_or_init(|| Views {
            window,
            web_view,
            unreachable,
        });
        let app = NSApplication::sharedApplication(mtm);
        menu::install(&app, &views.web_view, text, always_on_top);
        self.load_requested_page();
        views.window.makeKeyAndOrderFront(None);
        app.activate();
    }

    fn load_requested_page(&self) {
        let request = NSURLRequest::requestWithURL_cachePolicy_timeoutInterval(
            &self.ivars().requested_page.borrow(),
            NSURLRequestCachePolicy::UseProtocolCachePolicy,
            LOAD_TIMEOUT_SECONDS,
        );
        unsafe { self.views().web_view.loadRequest(&request) };
    }

    fn policy_for(&self, action: &WKNavigationAction) -> WKNavigationActionPolicy {
        let Some(url) = (unsafe { action.request() }).URL() else {
            return WKNavigationActionPolicy::Cancel;
        };
        let frame = unsafe { action.targetFrame() };
        let opens_new_window = frame.is_none();
        let embedded = frame.is_some_and(|frame| !unsafe { frame.isMainFrame() });
        if embedded {
            let page = unsafe { self.views().web_view.URL() };
            return if page.is_some_and(|page| allows_embedded(&page, &url)) {
                WKNavigationActionPolicy::Allow
            } else {
                WKNavigationActionPolicy::Cancel
            };
        }
        match destination(&url) {
            Destination::Armory => {
                self.ivars().requested_page.replace(url);
                if opens_new_window {
                    self.load_requested_page();
                    return WKNavigationActionPolicy::Cancel;
                }
                WKNavigationActionPolicy::Allow
            }
            Destination::SignIn if !opens_new_window => WKNavigationActionPolicy::Allow,
            Destination::SignIn | Destination::Browser => {
                NSWorkspace::sharedWorkspace().openURL(&url);
                WKNavigationActionPolicy::Cancel
            }
            Destination::Nowhere => WKNavigationActionPolicy::Cancel,
        }
    }

    fn remember_page(&self) {
        let shown = self
            .ivars()
            .views
            .get()
            .filter(|views| !views.web_view.isHidden())
            .and_then(|views| unsafe { views.web_view.URL() })
            .filter(|url| destination(url) == Destination::Armory)
            .and_then(|url| url.absoluteString());
        if let Some(page) = shown {
            self.ivars().settings.save_last_page(&page);
        }
    }

    fn zoom_to(&self, zoom: f64) {
        let zoom = self.ivars().settings.save_zoom(zoom);
        unsafe { self.views().web_view.setPageZoom(zoom) };
    }
}

fn window_title(web_view: &WKWebView) -> Retained<NSString> {
    unsafe { web_view.URL() }
        .filter(|url| destination(url) != Destination::Armory)
        .and_then(|url| url.host())
        .unwrap_or_else(|| NSString::from_str(APP_NAME))
}

fn keep_on_top(window: &NSWindow, on: bool) {
    let (level, behavior) = if on {
        (
            NSFloatingWindowLevel,
            NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::FullScreenAuxiliary,
        )
    } else {
        (
            NSNormalWindowLevel,
            NSWindowCollectionBehavior::FullScreenPrimary,
        )
    };
    let mut style = window.styleMask();
    style.set(NSWindowStyleMask::NonactivatingPanel, on);
    window.setStyleMask(style);
    window.setLevel(level);
    window.setCollectionBehavior(behavior);
}

fn new_window(mtm: MainThreadMarker) -> Retained<NSWindow> {
    NSWindow::setAllowsAutomaticWindowTabbing(false, mtm);
    let style = NSWindowStyleMask::Titled
        | NSWindowStyleMask::Closable
        | NSWindowStyleMask::Miniaturizable
        | NSWindowStyleMask::Resizable;
    let window: Retained<ArmoryWindow> = unsafe {
        msg_send![
            ArmoryWindow::alloc(mtm),
            initWithContentRect: NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(1100.0, 760.0)),
            styleMask: style,
            backing: NSBackingStoreType::Buffered,
            defer: false,
        ]
    };
    window.setHidesOnDeactivate(false);
    let window = Retained::into_super(Retained::into_super(window));
    unsafe { window.setReleasedWhenClosed(false) };
    window.setTitle(&NSString::from_str(APP_NAME));
    window.setAppearance(
        NSAppearance::appearanceNamed(unsafe { NSAppearanceNameDarkAqua }).as_deref(),
    );
    window.setBackgroundColor(Some(&page_color()));
    window.setTitlebarAppearsTransparent(true);
    window.setContentMinSize(NSSize::new(360.0, 420.0));
    window.center();
    window.setFrameAutosaveName(ns_string!("main"));
    window
}

fn new_web_view(content: &NSView, mtm: MainThreadMarker) -> Retained<WKWebView> {
    let web_view = unsafe {
        WKWebView::initWithFrame_configuration(
            WKWebView::alloc(mtm),
            content.bounds(),
            &WKWebViewConfiguration::new(mtm),
        )
    };
    web_view.setAutoresizingMask(
        NSAutoresizingMaskOptions::ViewWidthSizable | NSAutoresizingMaskOptions::ViewHeightSizable,
    );
    unsafe {
        web_view.setAllowsBackForwardNavigationGestures(true);
        web_view.setUnderPageBackgroundColor(Some(&page_color()));
        if web_view.respondsToSelector(sel!(_setDrawsBackground:)) {
            let _: () = msg_send![&web_view, _setDrawsBackground: false];
        }
    }
    web_view.setHidden(true);
    content.addSubview(&web_view);
    web_view
}

fn page_color() -> Retained<NSColor> {
    NSColor::colorWithSRGBRed_green_blue_alpha(17.0 / 255.0, 19.0 / 255.0, 19.0 / 255.0, 1.0)
}
