use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{MainThreadMarker, sel};
use objc2_app_kit::{
    NSButton, NSColor, NSFont, NSLayoutConstraint, NSStackView, NSTextAlignment, NSTextField,
    NSUserInterfaceLayoutOrientation, NSView,
};
use objc2_foundation::{NSArray, NSString};

use crate::text::Text;

const MARGIN: f64 = 24.0;

pub struct Unreachable {
    message: Retained<NSStackView>,
    retry: Retained<NSButton>,
}

impl Unreachable {
    pub fn new(parent: &NSView, target: &AnyObject, text: &Text, mtm: MainThreadMarker) -> Self {
        let title =
            NSTextField::wrappingLabelWithString(&NSString::from_str(text.unreachable_title), mtm);
        title.setFont(Some(&NSFont::boldSystemFontOfSize(20.0)));
        title.setAlignment(NSTextAlignment::Center);
        let hint =
            NSTextField::wrappingLabelWithString(&NSString::from_str(text.unreachable_hint), mtm);
        hint.setTextColor(Some(&NSColor::secondaryLabelColor()));
        hint.setAlignment(NSTextAlignment::Center);
        let retry = unsafe {
            NSButton::buttonWithTitle_target_action(
                &NSString::from_str(text.retry),
                Some(target),
                Some(sel!(reloadPage:)),
                mtm,
            )
        };
        retry.setKeyEquivalent(&NSString::from_str("\r"));

        let message = NSStackView::stackViewWithViews(
            &NSArray::from_slice(&[&*title as &NSView, &hint, &retry]),
            mtm,
        );
        message.setOrientation(NSUserInterfaceLayoutOrientation::Vertical);
        message.setSpacing(14.0);
        message.setHidden(true);
        message.setTranslatesAutoresizingMaskIntoConstraints(false);
        parent.addSubview(&message);
        NSLayoutConstraint::activateConstraints(&NSArray::from_retained_slice(&[
            message
                .centerXAnchor()
                .constraintEqualToAnchor(&parent.centerXAnchor()),
            message
                .centerYAnchor()
                .constraintEqualToAnchor(&parent.centerYAnchor()),
            message
                .widthAnchor()
                .constraintLessThanOrEqualToAnchor_constant(&parent.widthAnchor(), -2.0 * MARGIN),
        ]));
        Self { message, retry }
    }

    pub fn show(&self) {
        self.message.setHidden(false);
        self.retry.setEnabled(true);
    }

    pub fn retrying(&self) {
        self.retry.setEnabled(false);
    }

    pub fn hide(&self) {
        self.message.setHidden(true);
    }
}
