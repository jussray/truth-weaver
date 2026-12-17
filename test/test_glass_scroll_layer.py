"""Recurrence guard for the Truth Weaver glass scrolling layer.

Canon: near-black #05080C + gold line, glass panels with backdrop-filter,
CSS-first smooth scroll and rise/reveal, a prefers-reduced-motion kill
switch, and content that is never hidden waiting on animation. Checkout
and not-for-sale surfaces stay free of the motion layer.
"""

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read(relative: str) -> str:
    return (ROOT / relative).read_text(encoding="utf-8")


class GlassScrollLayerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.css = read("src/styles.css")
        cls.chrome = read("src/components/storefront/site-chrome.tsx")
        cls.shop = read("src/routes/shop.tsx")
        cls.product = read("src/routes/product.$handle.tsx")

    def test_canon_near_black_and_gold_line(self) -> None:
        self.assertIn("--tw-near-black: #05080C", self.css)
        self.assertIn("--ink: #05080C", self.css)
        self.assertIn("--tw-gold-line:", self.css)
        self.assertIn("background-color: var(--tw-near-black)", self.css)

    def test_glass_panels_use_backdrop_filter_with_fallback(self) -> None:
        self.assertIn(".glass-panel", self.css)
        self.assertIn("backdrop-filter: blur(16px)", self.css)
        self.assertIn("-webkit-backdrop-filter: blur(16px)", self.css)
        self.assertIn("border-color: var(--tw-gold-line)", self.css)
        # Browsers without backdrop-filter get an opaque near-black panel.
        self.assertIn("@supports not ((backdrop-filter: blur(1px))", self.css)
        self.assertIn("--tw-glass-fallback", self.css)

    def test_smooth_scroll_only_without_reduced_motion(self) -> None:
        no_preference = self.css.index(
            "@media (prefers-reduced-motion: no-preference)"
        )
        smooth = self.css.index("scroll-behavior: smooth")
        self.assertGreater(smooth, no_preference)
        self.assertIn("scroll-padding-top: 6.5rem", self.css)

    def test_content_is_never_hidden_waiting_on_animation(self) -> None:
        # Reveal/rise start at partial opacity; nothing starts invisible.
        self.assertNotIn("opacity: 0;", self.css)
        self.assertIn("@keyframes tw-reveal", self.css)
        self.assertIn("from { opacity: 0.35;", self.css)
        # Static default is fully visible; the scroll-driven animation is
        # gated behind @supports so unsupported browsers keep the page.
        reveal_default = re.search(
            r"\.scroll-reveal \{\s*opacity: 1;\s*transform: none;\s*\}", self.css
        )
        self.assertIsNotNone(reveal_default)
        self.assertIn("@supports (animation-timeline: view())", self.css)
        self.assertIn("animation-timeline: view()", self.css)

    def test_reduced_motion_kill_switch(self) -> None:
        kill = self.css.index("@media (prefers-reduced-motion: reduce)")
        tail = self.css[kill:]
        self.assertIn("scroll-behavior: auto", tail)
        self.assertIn("animation: none !important", tail)
        self.assertIn("transition: none !important", tail)
        self.assertIn("opacity: 1", tail)
        self.assertIn("transform: none", tail)

    def test_layer_is_wired_into_site_chrome(self) -> None:
        self.assertIn("glass-panel sticky", self.chrome)
        self.assertIn("rise-stagger", self.chrome)
        self.assertIn("scroll-reveal", self.chrome)

    def test_no_checkout_theatrics_and_not_for_sale_framing_kept(self) -> None:
        for surface in (self.shop, self.product):
            self.assertNotIn("scroll-reveal", surface)
            self.assertNotIn("glass-panel", surface)
            self.assertNotIn("rise-stagger", surface)
        self.assertIn("In development · Not for sale", self.shop)
        self.assertIn("Not for sale", self.product)


if __name__ == "__main__":
    unittest.main()
