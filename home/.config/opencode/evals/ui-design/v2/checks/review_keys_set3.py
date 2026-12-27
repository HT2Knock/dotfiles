KEYS = {}

KEYS["H11"] = [
    {
        "id": "combobox_arrow_keys_do_not_open",
        "patterns": [
            r"arrow(?:down|up).{0,80}(do not|don't|cannot|can't|not|won't).{0,40}open",
            r"(combobox|trigger|picker).{0,120}(no onkeydown|onkeydown|arrow key).{0,140}(open|menu|popover)",
            r"(open|opens).{0,80}on.{0,50}arrow(?:down|up| keys)",
        ],
        "evidence": r"(singleselectcombobox)",
        "evidence_lines": [
            (r"singleselectcombobox\.tsx", 82, 99),
        ],
    },
    {
        "id": "single_popover_width_and_height",
        "patterns": [
            r"(popover|popup|dropdown|option list|commandlist).{0,140}(trigger width|fixed to the trigger|fixed width|no max-height|max-height|max height|grow without|too narrow|long option)",
            r"(trigger width|max-height|max-h).{0,140}(popover|commandlist|list|option|truncat)",
        ],
        "evidence": r"(singleselectcombobox)",
        "evidence_lines": [
            (r"singleselectcombobox\.tsx", 101, 120),
        ],
    },
    {
        "id": "selected_trigger_label_no_title",
        "patterns": [
            r"(selected|trigger).{0,80}(label|value|name).{0,120}truncat.{0,140}(no title|without title|cannot be read|full)",
            r"truncat.{0,120}(no title|without title).{0,140}(selected|trigger|label)",
        ],
        "evidence": r"(singleselectcombobox)",
        "evidence_lines": [
            (r"singleselectcombobox\.tsx", 95, 97),
        ],
    },
    {
        "id": "fixed_amount_store_id_text_input",
        "patterns": [
            r"(store id|store filter).{0,140}(free.?text|text input|input|internal id|type an|typing|numeric)",
            r"(free.?text|text input|input).{0,120}(store id|store filter|store).{0,120}(instead of|choose|named|select)",
        ],
        "evidence": r"(store id)",
        "evidence_lines": [
            (r"fixedamountoneoffpage\.tsx", 473, 485),
        ],
    },
    {
        "id": "stale_store_not_cleared",
        "patterns": [
            r"(stale|not clear|never clear|keeps?|retains?|still selected).{0,120}(store|shopid|shop id|selected store)",
            r"(brand|platform|options?|storeoptions).{0,140}(change|load|update).{0,140}(keep|stale|not clear|clear)",
        ],
        "evidence": r"(trademarkstoreplatformfilters)",
        "evidence_lines": [
            (r"trademarkstoreplatformfilters\.tsx", 42, 81),
        ],
    },
]

KEYS["H12"] = [
    {
        "id": "rule_tabs_clickable_div",
        "patterns": [
            r"(rule tabs?|tabs?).{0,140}(clickable )?div.{0,160}(onclick|keyboard|button|aria-pressed|focus)",
            r"(clickable div|div.{0,40}onclick).{0,160}(keyboard|button|aria-pressed|focus|role)",
        ],
        "evidence": r"(create/page\.tsx)",
        "evidence_lines": [
            (r"create/page\.tsx", 807, 862),
        ],
    },
    {
        "id": "icon_controls_no_accessible_name",
        "patterns": [
            r"(icon|arrowleft|arrowright|trash|x svg|icon-only).{0,160}(no|missing|without|lacks?).{0,80}(aria-label|accessible name|label|button)",
            r"(move-left|move left|remove x|remove control|trash).{0,120}(no|missing|without).{0,80}(aria-label|accessible name|label|button)",
            r"(no|missing|without).{0,60}(aria-label|accessible name).{0,120}(icon|button|svg|trash)",
        ],
        "evidence": r"(create/page\.tsx)",
        "evidence_lines": [
            (r"create/page\.tsx", 829, 859),
            (r"create/page\.tsx", 897, 904),
        ],
    },
    {
        "id": "form_labels_not_associated",
        "patterns": [
            r"(label|fieldlabel).{0,160}(no|missing|without|lacks?).{0,80}(htmlfor|for=|associated|tied)",
            r"(htmlfor|label association).{0,120}(missing|no |not|absent)",
            r"(labels?).{0,160}(not associated|not tied|not linked|no htmlfor)",
        ],
        "evidence": r"(create/page\.tsx)",
        "evidence_lines": [
            (r"create/page\.tsx", 553, 577),
            (r"create/page\.tsx", 937, 953),
            (r"create/page\.tsx", 1107, 1133),
            (r"create/page\.tsx", 1201, 1249),
            (r"create/page\.tsx", 1275, 1293),
        ],
    },
    {
        "id": "checkbox_label_onclick_no_oncheckedchange",
        "patterns": [
            r"(checkbox|accumulate|additional rules).{0,180}(onclick|label).{0,180}(oncheckedchange|keyboard|toggle|no handler|missing)",
            r"(oncheckedchange).{0,120}(missing|absent|no|not set|omit|without)",
            r"(checkbox).{0,160}(no oncheckedchange|label onclick|keyboard)",
        ],
        "evidence": r"(create/page\.tsx)",
        "evidence_lines": [
            (r"create/page\.tsx", 1135, 1149),
            (r"create/page\.tsx", 1253, 1270),
        ],
    },
    {
        "id": "select_all_no_indeterminate",
        "patterns": [
            r"(select.?all|header checkbox).{0,160}(indeterminate|partial|some selected)",
            r"(indeterminate).{0,140}(select.?all|allselected|checkbox|some rows)",
            r"(select.?all|allselected).{0,140}(no|missing|without).{0,80}indeterminate",
        ],
        "evidence": r"(promotionstable)",
        "evidence_lines": [
            (r"promotionstable\.tsx", 239, 245),
            (r"promotionstable\.tsx", 489, 511),
        ],
    },
]

KEYS["H13"] = [
    {
        "id": "dialogs_no_max_height",
        "patterns": [
            r"(dialog|dialogcontent|modal).{0,180}(max-height|max-h|overflow-y|overflow|scroll|viewport|cut off|tall|grow past)",
            r"(no max-height|max-h|overflow-y-auto|max-h-\[calc).{0,140}(dialog|modal|dialogcontent)",
        ],
        "evidence": r"(batchskureplacementmodal)",
        "evidence_lines": [
            (r"batchskureplacementmodal\.tsx", 100, 108),
        ],
    },
    {
        "id": "original_sku_unbounded_radiogroup",
        "patterns": [
            r"(radio ?group|radio list|sku to replace|original sku).{0,160}(no search|unsearchable|unbounded|many lines|all order lines|overflow|scroll|too long|height cap)",
            r"(search).{0,100}(missing|no search|absent).{0,120}(sku|line|radio|list)",
        ],
        "evidence": r"(?=[\s\S]*skureplacementmodal)(?=[\s\S]*radiogroup)",
        "evidence_lines": [
            (r"skureplacementmodal\.tsx", 101, 142),
        ],
    },
    {
        "id": "first_line_preselected",
        "patterns": [
            r"(preselect|pre-select|auto.?select|defaults? to|selects?).{0,140}(first (order )?line|first sku|index 0|first item)",
            r"(first (order )?line|first sku).{0,140}(preselect|pre-select|auto.?select|default|selected|wrong)",
        ],
        "evidence": r"(selectedlineindex)",
        "evidence_lines": [
            (r"skureplacementmodal\.tsx", 42, 58),
        ],
    },
    {
        "id": "product_names_truncated",
        "patterns": [
            r"(product name|sku name|names?).{0,140}(truncat|cut off|clipped).{0,140}(no title|without title|wrap|break-words|long|cannot)",
            r"(truncat).{0,140}(product|name|sku).{0,140}(wrap|break-words|long|cut)",
        ],
        "evidence": r"(skusearchpicker)",
        "evidence_lines": [
            (r"skusearchpicker\.tsx", 114, 135),
            (r"skusearchpicker\.tsx", 188, 215),
        ],
    },
    {
        "id": "picker_no_accessible_label",
        "patterns": [
            r"(accessible name|aria-label|label).{0,160}(missing|no|not|absent|lacks?|placeholder)",
            r"(picker|input|command|combobox).{0,140}(no|missing|without).{0,80}(accessible name|label|aria-label)",
            r"(placeholder).{0,120}(only|no label|not a label|instead of a label)",
        ],
        "evidence": r"(skusearchpicker|productinsertionmodal)",
        "evidence_lines": [
            (r"skusearchpicker\.tsx", 22, 27),
            (r"skusearchpicker\.tsx", 145, 160),
            (r"batchskureplacementmodal\.tsx", 129, 154),
            (r"productinsertionmodal\.tsx", 85, 100),
        ],
    },
]

KEYS["H14"] = [
    {
        "id": "rows_error_no_retry_state",
        "patterns": [
            r"(no|missing).{0,80}(error state|error handling|retry).{0,140}(validation rows|rows|load|fetch)",
            r"(rows|validation rows|fetch).{0,140}(error|fail).{0,140}(no error state|retry|not handled|empty state|no validation rows returned)",
        ],
        "evidence": r"(transferorderpreviewstep)",
        "evidence_lines": [
            (r"transferorderpreviewstep\.tsx", 72, 82),
        ],
    },
    {
        "id": "continue_enabled_during_load_error_empty",
        "patterns": [
            r"(continue|confirm|primary).{0,140}(button|action)?.{0,140}(enabled|not disabled|stays? active|remains? enabled).{0,160}(loading|error|fail|empty|rows)",
            r"(continue to confirm).{0,180}(canconfirm|errorrows|loading|error|empty)",
            r"(disabled|primarydisabled).{0,160}(isloading|rowserror|rows\.length|empty)",
        ],
        "evidence": r"(transferorderpreviewstep)",
        "evidence_lines": [
            (r"transferorderpreviewstep\.tsx", 130, 138),
        ],
    },
    {
        "id": "rows_no_pagination",
        "patterns": [
            r"(validation rows?|rows|table|preview).{0,160}(no pagination|unpaginated|renders? every|all rows|every row).{0,160}(2000|2,000|long|pagination|previous|next)?",
            r"(pagination|page controls|page size).{0,140}(missing|no|absent|not).{0,120}(rows|preview|table)",
            r"(no pagination).{0,140}(rows|preview|table)",
        ],
        "evidence": r"(transferorderpreviewstep|transferorderuploadstep)",
        "evidence_lines": [
            (r"transferorderpreviewstep\.tsx", 97, 126),
            (r"transferorderuploadstep\.tsx", 203, 209),
        ],
    },
    {
        "id": "airr_code_header_ambiguous",
        "patterns": [
            r"(airr code).{0,140}(ambiguous|header|label|column|should (say|be) l1|l1 airr)",
            r"(header|column).{0,100}(airr code).{0,100}(ambiguous|l1|label)",
        ],
        "evidence": r"(transferorderpreviewstep)",
        "evidence_lines": [
            (r"transferorderpreviewstep\.tsx", 83, 95),
        ],
    },
    {
        "id": "transfer_to_state_not_filtered_or_cleared",
        "patterns": [
            r"(transfer to|destination|to warehouse).{0,180}(purpose|source|from|country|invalid|stale|not respect|ignore)",
            r"(purpose|transfer from|source).{0,160}(ignore|not respect|does not|doesn't|not).{0,100}(transfer to|destination|to warehouse|filter|clear)",
        ],
        "evidence": r"(transferorderuploadstep)",
        "evidence_lines": [
            (r"transferorderuploadstep\.tsx", 90, 135),
        ],
    },
]

KEYS["H15"] = [
    {
        "id": "table_1560_min_width",
        "patterns": [
            r"(min-w-\[1560px\]|1560\s?px|172\s?px).{0,180}(horizontal|scroll|wide|laptop|squeez|cramp|fixed)",
            r"(table|grid|columns).{0,180}(min-w-\[1560px\]|1560\s?px|fixed 172|horizontal scroll)",
        ],
        "evidence": r"(promotionstable)",
        "evidence_lines": [
            (r"promotionstable\.tsx", 20, 21),
            (r"promotionstable\.tsx", 245, 262),
            (r"promotionstable\.tsx", 280, 322),
        ],
    },
    {
        "id": "store_badge_truncate_no_title",
        "patterns": [
            r"(storebadge|store badge|store name).{0,140}(truncat|cut off|clipped).{0,140}(no title|without title|full name|unavailable|wrap)",
            r"(truncat).{0,140}(store|badge).{0,140}(no title|full|wrap|unavailable)",
        ],
        "evidence": r"(promotionstable)",
        "evidence_lines": [
            (r"promotionstable\.tsx", 79, 89),
        ],
    },
    {
        "id": "store_badges_nowrap_row",
        "patterns": [
            r"(storebadges|store badges).{0,160}(nowrap|one row|inline row|horizontal|crowd|squeez|overflow|flex-nowrap)",
            r"(nowrap|flex-nowrap).{0,140}(store|badge)",
        ],
        "evidence": r"(promotionstable)",
        "evidence_lines": [
            (r"promotionstable\.tsx", 94, 131),
        ],
    },
    {
        "id": "tiny_badge_and_bundle_text",
        "patterns": [
            r"(10\.5px|10px|11px|text-\[10|text-\[11).{0,180}(small|tiny|readab|hard to read|legib|font|text|below|minimum)",
            r"(font|text|type).{0,140}(too small|tiny|below 12|10\.5|10px|11px|read)",
        ],
        "evidence": r"(promotionstable)",
        "evidence_lines": [
            (r"promotionstable\.tsx", 79, 89),
            (r"(?<![a-z])badges\.tsx", 12, 55),
            (r"(?<![a-z])bundlecomponents\.tsx", 38, 45),
            (r"(?<![a-z])bundlecomponents\.tsx", 113, 130),
        ],
    },
    {
        "id": "filter_bar_single_flex_wrap_row",
        "patterns": [
            r"(filters?|filter bar|filter row|filter fields).{0,180}(one flex-wrap row|single row|one row|flex-wrap|uneven|misalign|inconsistent|wrap|cramp)",
            r"(flex-wrap|wrap).{0,140}(filters?|filter bar|controls).{0,140}(uneven|misalign|inconsistent|row|width)",
        ],
        "evidence": r"(promotions/page\.tsx)",
        "evidence_lines": [
            (r"promotions/page\.tsx", 255, 449),
        ],
    },
]
