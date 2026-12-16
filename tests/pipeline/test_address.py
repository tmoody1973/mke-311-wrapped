import pytest

from pipeline.address import AddressKey, block_label, normalize_address


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("4141 N 47TH ST, MILWAUKEE, WI, 53216-1528", (4141, "N", "47TH", "ST")),
        ("3942 S 1ST PL", (3942, "S", "1ST", "PL")),
        ("2400-2410 N Teutonia Ave", (2400, "N", "TEUTONIA", "AV")),
        ("612 W ABBOTT AV #2", (612, "W", "ABBOTT", "AV")),
        ("N 27TH ST & W WELLS ST", None),
        ("N 27TH ST AND W WELLS ST", None),
        ("null", None),
        ("", None),
        (None, None),
        # no direction token: dir is "", rest is street + type
        ("500 BROADWAY", (500, "", "BROADWAY", None)),
        ("100 Plankinton Ave", (100, "", "PLANKINTON", "AV")),
        # long-form spellings seen in the 311 data
        ("12 S First Street", (12, "S", "1ST", "ST")),
        ("5 W Wells Blvd", (5, "W", "WELLS", "BL")),
        ("5 W Capitol Boulevard", (5, "W", "CAPITOL", "BL")),
        ("5 N Swan Ln", (5, "N", "SWAN", "LA")),
        ("5 N Swan Cir", (5, "N", "SWAN", "CR")),
        ("5 N Swan Pkwy", (5, "N", "SWAN", "PK")),
        ("5 N Swan Way", (5, "N", "SWAN", "WA")),
        ("5 N Swan St.", (5, "N", "SWAN", "ST")),
        # house-number suffix letter / ADJ dropped; multi-word street kept
        ("1146 A W ATKINSON AV, MILWAUKEE, WI, 53206", (1146, "W", "ATKINSON", "AV")),
        ("717 ADJ W HOLT AV", (717, "W", "HOLT", "AV")),
        ("5202 W Blue Mound Rd", (5202, "W", "BLUE MOUND", "RD")),
        ("2111 E Ivanhoe Pl #309, Milwaukee, WI 53202, USA", (2111, "E", "IVANHOE", "PL")),
        ("100 E Main APT 4", (100, "E", "MAIN", None)),
        ("100 E Main Unit 4B", (100, "E", "MAIN", None)),
        ("4702A N 44TH ST", (4702, "N", "44TH", "ST")),
        ("2005-A N 36TH ST", (2005, "N", "36TH", "ST")),
        # junk
        ("W Oklahoma Ave", None),
        ("MILWAUKEE", None),
    ],
)
def test_normalize(raw, expected):
    assert normalize_address(raw) == expected


def test_returns_address_key():
    assert isinstance(normalize_address("3942 S 1ST PL"), AddressKey)


def test_block_label():
    assert block_label(AddressKey(2663, "S", "HOWELL", "AV")) == "2600 S HOWELL AV"


def test_block_label_no_dir_no_type():
    assert block_label(AddressKey(512, "", "BROADWAY", None)) == "500 BROADWAY"
