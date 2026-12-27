use objc2::rc::Retained;
use objc2_foundation::{NSString, NSURL};

pub const HOME: &str = "https://forever-armory.vercel.app/";
const HOST: &str = "forever-armory.vercel.app";

#[derive(Debug, PartialEq, Eq)]
pub enum Destination {
    Armory,
    Browser,
    Nowhere,
}

pub fn destination(url: &NSURL) -> Destination {
    let scheme = url.scheme().map(|scheme| scheme.to_string().to_lowercase());
    let host = url.host().map(|host| host.to_string().to_lowercase());
    match (scheme.as_deref(), host.as_deref()) {
        (Some("https"), Some(HOST)) if url.port().is_none_or(|port| port.intValue() == 443) => {
            Destination::Armory
        }
        (Some("https" | "http"), Some(_)) => Destination::Browser,
        _ => Destination::Nowhere,
    }
}

pub fn parse(address: &str) -> Option<Retained<NSURL>> {
    NSURL::URLWithString(&NSString::from_str(address))
}

pub fn opening_page(last_page: Option<&str>) -> Retained<NSURL> {
    last_page
        .and_then(parse)
        .filter(|url| destination(url) == Destination::Armory)
        .unwrap_or_else(|| parse(HOME).expect("the home address is a valid URL"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn destination_of(address: &str) -> Destination {
        destination(&parse(address).unwrap())
    }

    #[test]
    fn armory_pages_stay_in_the_window() {
        for address in [
            HOME,
            "https://forever-armory.vercel.app/us/name-surname/guide",
            "https://forever-armory.vercel.app/us/name-surname/dungeons#ragefire",
            "https://FOREVER-ARMORY.vercel.app/viewer.html",
            "https://forever-armory.vercel.app:443/",
        ] {
            assert_eq!(destination_of(address), Destination::Armory, "{address}");
        }
    }

    #[test]
    fn other_sites_open_in_the_browser() {
        for address in [
            "https://www.wowhead.com/forever/quest=1",
            "http://forever-armory.vercel.app/",
            "https://forever-armory.vercel.app:8443/",
            "https://forever-armory.vercel.app.example.com/",
            "https://forever-armory.vercel.app@example.com/",
            "https://example.com/https://forever-armory.vercel.app/",
        ] {
            assert_eq!(destination_of(address), Destination::Browser, "{address}");
        }
    }

    #[test]
    fn local_files_and_app_links_go_nowhere() {
        for address in [
            "file:///etc/hosts",
            "javascript:alert(1)",
            "data:text/html,hello",
            "about:blank",
            "facetime://example",
        ] {
            assert_eq!(destination_of(address), Destination::Nowhere, "{address}");
        }
    }

    #[test]
    fn reopens_the_last_armory_page() {
        let page = "https://forever-armory.vercel.app/eu/name-surname/quests";
        let opened = |last| opening_page(last).absoluteString().unwrap().to_string();
        assert_eq!(opened(Some(page)), page);
        assert_eq!(opened(None), HOME);
        assert_eq!(opened(Some("https://example.com/")), HOME);
        assert_eq!(opened(Some("")), HOME);
    }
}
