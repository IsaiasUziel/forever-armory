use objc2::rc::Retained;
use objc2_foundation::{NSString, NSURL};

const HOME: &str = "https://forever-armory.vercel.app/";
const HOST: &str = "forever-armory.vercel.app";
const DISCORD_HOST: &str = "discord.com";
const DISCORD_SIGN_IN_PATHS: [&str; 3] = ["/login", "/register", "/oauth2/authorize"];
const CALLBACK_HOST: &str = "groovy-ocelot-982.convex.site";
const CALLBACK_PATH: &str = "/oauth/discord/callback";

#[derive(Debug, PartialEq, Eq)]
pub enum Destination {
    Armory,
    SignIn,
    Browser,
    Nowhere,
}

pub fn destination(url: &NSURL) -> Destination {
    let scheme = url.scheme().map(|scheme| scheme.to_string().to_lowercase());
    let host = url.host().map(|host| host.to_string().to_lowercase());
    let path = url.path().map(|path| path.to_string()).unwrap_or_default();
    let secure =
        scheme.as_deref() == Some("https") && url.port().is_none_or(|port| port.intValue() == 443);
    match (scheme.as_deref(), host.as_deref()) {
        (_, Some(HOST)) if secure => Destination::Armory,
        (_, Some(DISCORD_HOST)) if secure && DISCORD_SIGN_IN_PATHS.contains(&path.as_str()) => {
            Destination::SignIn
        }
        (_, Some(CALLBACK_HOST)) if secure && path == CALLBACK_PATH => Destination::SignIn,
        (Some("https" | "http"), Some(_)) => Destination::Browser,
        _ => Destination::Nowhere,
    }
}

pub fn allows_embedded(page: &NSURL, embedded: &NSURL) -> bool {
    match destination(embedded) {
        Destination::Armory => true,
        _ => {
            let scheme = embedded
                .scheme()
                .map(|scheme| scheme.to_string().to_lowercase());
            destination(page) == Destination::SignIn
                && matches!(scheme.as_deref(), Some("https" | "about"))
        }
    }
}

pub fn parse(address: &str) -> Option<Retained<NSURL>> {
    NSURL::URLWithString(&NSString::from_str(address))
}

pub fn home() -> Retained<NSURL> {
    parse(HOME).expect("the home address is a valid URL")
}

pub fn opening_page(last_page: Option<&str>) -> Retained<NSURL> {
    last_page
        .and_then(parse)
        .filter(|url| destination(url) == Destination::Armory)
        .unwrap_or_else(home)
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
    fn signing_in_with_discord_stays_in_the_window() {
        for address in [
            "https://discord.com/oauth2/authorize?client_id=1&scope=identify",
            "https://discord.com/login?redirect_to=%2Foauth2%2Fauthorize",
            "https://discord.com/register?redirect_to=%2Foauth2%2Fauthorize",
            "https://groovy-ocelot-982.convex.site/oauth/discord/callback?code=1&state=2",
        ] {
            assert_eq!(destination_of(address), Destination::SignIn, "{address}");
        }
    }

    #[test]
    fn only_the_sign_in_page_embeds_other_sites() {
        let allows =
            |page, embedded| allows_embedded(&parse(page).unwrap(), &parse(embedded).unwrap());
        let sign_in = "https://discord.com/login";
        let captcha = "https://newassets.hcaptcha.com/captcha/v1/hcaptcha.html";
        let viewer = "https://forever-armory.vercel.app/viewer.html";
        assert!(allows(HOME, viewer));
        assert!(!allows(HOME, captcha));
        assert!(!allows(HOME, sign_in));
        assert!(!allows("https://discord.com/channels/@me", captcha));
        assert!(allows(sign_in, captcha));
        assert!(allows(sign_in, "about:blank"));
        assert!(!allows(sign_in, "http://example.com/"));
        assert!(!allows(sign_in, "file:///etc/hosts"));
    }

    #[test]
    fn other_sites_open_in_the_browser() {
        for address in [
            "https://discord.com/",
            "https://discord.com/terms",
            "https://discord.com/login/other",
            "http://discord.com/login",
            "https://discord.com:8443/login",
            "https://discord.com.example.com/login",
            "https://discord.com@example.com/login",
            "https://groovy-ocelot-982.convex.site/",
            "https://example.convex.site/oauth/discord/callback",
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
        assert_eq!(opened(Some("https://discord.com/login")), HOME);
        assert_eq!(opened(Some("")), HOME);
    }
}
