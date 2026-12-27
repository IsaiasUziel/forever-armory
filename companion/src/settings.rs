use objc2::rc::Retained;
use objc2_foundation::{NSString, NSUserDefaults, ns_string};

const SMALLEST_ZOOM: f64 = 0.5;
const LARGEST_ZOOM: f64 = 3.0;

pub struct Settings(Retained<NSUserDefaults>);

impl Settings {
    pub fn open() -> Self {
        Self(NSUserDefaults::standardUserDefaults())
    }

    pub fn last_page(&self) -> Option<String> {
        self.0
            .stringForKey(ns_string!("lastPage"))
            .map(|page| page.to_string())
    }

    pub fn save_last_page(&self, page: &NSString) {
        unsafe {
            self.0.setObject_forKey(Some(page), ns_string!("lastPage"));
        }
    }

    pub fn always_on_top(&self) -> bool {
        self.0.boolForKey(ns_string!("alwaysOnTop"))
    }

    pub fn save_always_on_top(&self, on: bool) {
        self.0.setBool_forKey(on, ns_string!("alwaysOnTop"));
    }

    pub fn zoom(&self) -> f64 {
        usable_zoom(self.0.doubleForKey(ns_string!("zoom")))
    }

    pub fn save_zoom(&self, zoom: f64) -> f64 {
        let zoom = usable_zoom(zoom);
        self.0.setDouble_forKey(zoom, ns_string!("zoom"));
        zoom
    }
}

fn usable_zoom(zoom: f64) -> f64 {
    if zoom > 0.0 {
        zoom.clamp(SMALLEST_ZOOM, LARGEST_ZOOM)
    } else {
        1.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zoom_stays_readable() {
        assert_eq!(usable_zoom(0.0), 1.0);
        assert_eq!(usable_zoom(f64::NAN), 1.0);
        assert_eq!(usable_zoom(1.2), 1.2);
        assert_eq!(usable_zoom(0.1), SMALLEST_ZOOM);
        assert_eq!(usable_zoom(9.0), LARGEST_ZOOM);
    }
}
