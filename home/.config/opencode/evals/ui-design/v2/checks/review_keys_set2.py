KEYS = {}

KEYS["H6"] = [
    {
        "id": "missing_skip_link",
        "patterns": [
            r"(no|missing|without|lacks?).{0,60}skip.{0,20}(link|content|main)",
            r"skip.{0,20}(link|content|main).{0,120}(is )?(missing|absent|not present|does not exist|not rendered)",
            r"add.{0,35}skip.{0,20}(link|content|main)",
        ],
        "evidence": r"\(portal\)/layout\.tsx",
    },
    {
        "id": "tap_targets_under_44",
        "patterns": [
            r"(under|below|smaller than|less than)\s*44\s?px",
            r"(h-9|h-8|py-1\.5).{0,240}(44\s?px|44 px|tap target|touch target|too small|under)",
            r"(44\s?px|44 px|tap target|touch target).{0,240}(h-9|h-8|py-1\.5|too small|under)",
        ],
        "evidence": r"(button\.tsx:2[1-5]|input\.tsx:1[0-2]|portalnav\.tsx:2[6-9]|portalnav\.tsx:3[01])",
    },
    {
        "id": "destructive_contrast",
        "patterns": [
            r"(destructive|--destructive|error (text|colour|color)).{0,260}(contrast|4\.5|below|fail|too light|light|readab|wcag)",
            r"(contrast|4\.5|wcag).{0,240}(destructive|error text|error colour|error color|globals\.css)",
        ],
        "evidence": r"globals\.css:84",
    },
    {
        "id": "invalid_input_no_border",
        "patterns": [
            r"(aria-invalid|invalid (state|input|field)|error state).{0,260}(border|danger|red|destructive|style|no .{0,40}(visual|border|style)|missing)",
            r"(input|textarea).{0,240}(aria-invalid|invalid).{0,240}(border|style|missing|no )",
        ],
        "evidence": r"(?=[\s\S]*(?:input\.tsx:1[0-2]|textarea\.tsx:(?:9|1[0-1])))(?=[\s\S]*(?:aria-invalid|border-destructive))",
    },
    {
        "id": "nav_active_on_record_detail",
        "patterns": [
            r"(portalnav|aria-current|islogpage).{0,280}(damaged-returns|record detail|detail page|\[id\]).{0,240}(active|aria-current|log a return|my uploads)",
            r"(log a return|log form).{0,240}(active|aria-current).{0,240}(record|detail|\[id\]|damaged-returns)",
            r"(record|detail).{0,220}(log a return|damaged-returns).{0,220}(active|aria-current|my uploads)",
        ],
        "evidence": r"(portalnav\.tsx:1[7-9]|portalnav\.tsx:20|islogpage|pathname\.startswith\([\"']/damaged-returns)",
    },
]
KEYS["H7"] = [
    {
        "id": "sheet_focus_management",
        "patterns": [
            r"(sheetcontent|sheet\.tsx|sheet).{0,260}(no|missing|lacks?|without).{0,140}(onopenautofocus|oncloseautofocus|focus (trap|return|management)|initial focus|return focus|restore focus|opener)",
            r"(onopenautofocus|oncloseautofocus|returnfocusref).{0,260}(missing|no |not|opener|initial|restore|return)",
            r"(focus).{0,160}(opener|body|container).{0,200}(sheet|drawer)",
        ],
        "evidence": r"(sheet\.tsx:5[5-9]|sheet\.tsx:6[0-9]|sheet\.tsx:7[0-3]|returnfocusref)",
    },
    {
        "id": "upload_tap_targets",
        "patterns": [
            r"(h-9|h-6|h-7|h-4 w-4).{0,240}(44|tap target|touch target|too small|below|under)",
            r"(under|below|smaller than|less than)\s*44\s?px",
            r"(button|close|remove|control).{0,240}(h-9|h-6|h-7).{0,160}(44|tap|touch|too small)",
        ],
        "evidence": r"(uploadasndrawer|uploadgrndrawer|uploadpodrawer|pogrnmultifiledropzone|filedropzone)",
    },
    {
        "id": "disabled_preview_no_reason",
        "patterns": [
            r"(preview|primary|action).{0,200}button.{0,180}disabled.{0,260}(reason|missing|hint|message|aria-describedby|why|explain)",
            r"(disabled.{0,120}(preview|next|submit)|preview.{0,140}disabled).{0,260}(no .{0,50}(reason|hint|message)|missing|aria-describedby|explain)",
            r"(aria-describedby|missinghint|missing fields?).{0,240}(preview|disabled|upload)",
        ],
        "evidence": r"(uploadasndrawer|uploadgrndrawer|uploadpodrawer|missinghint)",
    },
    {
        "id": "error_banner_not_focused",
        "patterns": [
            r"(alert|error|validation).{0,260}(not .{0,40}(scroll|focus)|no .{0,50}(focus|tabindex)|off.?screen|scroll into view|focus ring)",
            r"(pogrnvalidationissues|pogrnpreviewtable|role=.?alert).{0,260}(no .{0,50}(tabindex|focus)|tabindex|focus)",
        ],
        "evidence": r"(pogrnpreviewtable|pogrnvalidationissues|useerrorbannerfocus)",
    },
    {
        "id": "stepper_missing_aria_current",
        "patterns": [
            r"(stepper|step|progress).{0,240}(no|missing|lacks?|without).{0,140}(aria-current|current step|step state)",
            r"(aria-current).{0,180}(step|stepper)",
        ],
        "evidence": r"stepper\.tsx",
    },
]
KEYS["H8"] = [
    {
        "id": "sku_name_column_too_narrow",
        "patterns": [
            r"(skutable|product name|first column).{0,280}(w-\[160px\]|160\s?px|w-\[260px\]|280\s?px|narrow|squeez).{0,220}(w-\[160px\]|160|narrow|squeez|280|widen)?",
            r"(w-\[160px\]).{0,180}(product name|first column|squeez|narrow)",
        ],
        "evidence": r"(skutable\.tsx:2(?:4[8-9]|5[0-2])|skutable\.tsx:5(?:1[8-9]|2[0-2]))",
    },
    {
        "id": "sku_name_unclamped",
        "patterns": [
            r"(skutable|product name|sku name).{0,280}(no .{0,50}(clamp|title)|line-clamp|truncat|title|break-words).{0,240}(long|wrap|clamp|title|unbounded)?",
            r"(long .{0,30}names?).{0,220}(wrap|unbounded|clamp|title).{0,200}(skutable|line-clamp|title)",
        ],
        "evidence": r"(skutable\.tsx:54[0-9]|line-clamp-3|title=\{sku\.skuname\})",
    },
    {
        "id": "sku_headers_squeezed",
        "patterns": [
            r"(available inventory|unverified changes|header).{0,240}(max-w-\[110px\]|110\s?px|narrow|squeez|wrap).{0,220}(min-w-\[130px\]|min-w|wrap|squeez|narrow)?",
            r"(max-w-\[110px\]).{0,180}(available inventory|unverified changes|header|wrap|squeez)",
        ],
        "evidence": r"(skutable\.tsx:30[2-9]|skutable\.tsx:32[0-7]|max-w-\[110px\]|min-w-\[130px\])",
    },
    {
        "id": "buffer_note_bare_dd",
        "patterns": [
            r"(buffernote|virtual buffer|warehousebreakdown).{0,280}(bare|no .{0,40}(dt|term)|orphan|dd).{0,240}(dt|term|definition|screen reader|sr-only|label)",
            r"(dd|definition value).{0,240}(no .{0,40}(dt|term)|missing .{0,40}(dt|term)|bare).{0,180}(buffer|warehousebreakdown)",
        ],
        "evidence": r"(warehousebreakdown\.tsx:(?:27|28|29|30|31|32|33)|buffernote)",
    },
    {
        "id": "warehouse_split_unavailable_no_note",
        "patterns": [
            r"(breakdownavailable|warehousebreakdown|warehouse split).{0,280}(false|unavailable|no .{0,40}(note|explanation)|shows? total|without).{0,220}(note|unavailable|explanation|split|total)",
            r"(warehouse split).{0,220}(not available|unavailable|no note|missing note)",
        ],
        "evidence": r"(warehousebreakdown\.tsx:46|warehousebreakdown\.tsx:8[0-9]|breakdownavailable|warehouse split not available)",
    },
]
KEYS["H9"] = [
    {
        "id": "split_card_unbounded_height",
        "patterns": [
            r"(allocationlogicstrip|l2.{0,12}l3|platform split).{0,280}(no .{0,50}(height|max-height|cap|scroll)|unbounded|very tall|grows? without|space-y-2).{0,220}(max-h|scroll|overflow|height|cap|capped)?",
            r"(space-y-2).{0,180}(allocationlogicstrip|l2.{0,12}l3|split).{0,180}(max-h-60|overflow-y-auto|height|scroll)",
        ],
        "evidence": r"(allocationlogicstrip\.tsx:(?:96|97|98)|max-h-60)",
    },
    {
        "id": "listing_chip_overflow",
        "patterns": [
            r"(allocationtree|l3 (listing )?chip|listing chip).{0,280}(max-w-full|whitespace-nowrap|break-all|overflow|long).{0,220}(overflow|cell|column|wrap|identifier|width)?",
            r"(item/model|itemid|modelid).{0,220}(whitespace-nowrap|break-all|overflow)",
        ],
        "evidence": r"allocationtree\.tsx:1(?:3[8-9]|4[0-9]|5[0-9])",
    },
    {
        "id": "l2_badges_collide",
        "patterns": [
            r"(l2 (row )?badges?|tonebadge|badges?|shared|gift).{0,280}(collide|overlap|squeez|no flex-wrap|without flex-wrap|inline|ml-).{0,220}(flex-wrap|wrap|gap|overlap|collide)?",
            r"(badges?).{0,220}(collide|overlap|squeez).{0,180}(flex-wrap|gap|wrap)",
        ],
        "evidence": r"allocationtree\.tsx:2(?:7[5-9]|8[0-9]|9[0-6])",
    },
    {
        "id": "l2_quantity_wrap",
        "patterns": [
            r"(l2|available units|pcs).{0,240}(wrap|two lines|break).{0,220}(whitespace-nowrap|nowrap|available|pcs)?",
            r"(available units|pcs).{0,220}(no whitespace-nowrap|without whitespace-nowrap|wrap)",
        ],
        "evidence": r"allocationtree\.tsx:3(?:4[0-9]|50)",
    },
    {
        "id": "kpi_red_at_zero",
        "patterns": [
            r"(held|no listing|heldnolisting|l1l3kpis).{0,280}(always red|text-red-600|red).{0,220}(zero|> 0|>0|condition|only when)",
            r"(text-red-600).{0,220}(zero|heldnolisting|held-no-listing)",
        ],
        "evidence": r"l1l3kpis\.tsx:5[5-8]",
    },
]
KEYS["H10"] = [
    {
        "id": "ledger_no_fixed_layout",
        "patterns": [
            r"(inventoryledgertable|ledger table).{0,280}(min-w-\[1500px\]|1500|no .{0,50}(table-fixed|colgroup|column widths)|squeez).{0,240}(table-fixed|colgroup|column|scroll|squeez|width)?",
            r"(table-fixed|colgroup|column_widths).{0,220}(inventoryledgertable|ledger table|1500|squeez)",
        ],
        "evidence": r"(inventoryledgertable\.tsx:221|table-fixed|colgroup|column_widths)",
    },
    {
        "id": "ledger_warehouse_wrap",
        "patterns": [
            r"(warehousename|warehouse name|warehouse location).{0,280}(break-words|truncate|title|wraps?|tall).{0,220}(truncate|title|tall|wrap|clipped)?",
            r"(break-words).{0,200}(warehouse|location|row|tall).{0,180}(truncate|title|clipped|wrap)",
        ],
        "evidence": r"(inventoryledgertable\.tsx:10[3-9]|warehousename.{0,100}break-words)",
    },
    {
        "id": "ledger_long_cells_unbounded",
        "patterns": [
            r"(code|seller sku|brand|product name|skugroup).{0,300}(no .{0,50}(truncate|title|clamp)|min-w-48|break-words|unbounded).{0,240}(truncate|title|line-clamp|clipped)?",
            r"(min-w-48|product name).{0,220}(no .{0,40}(clamp|truncate|title)|unbounded|grow)",
        ],
        "evidence": r"(inventoryledgertable\.tsx:13[6-9]|inventoryledgertable\.tsx:14[0-7]|min-w-48|line-clamp-2)",
    },
    {
        "id": "view_detail_wraps",
        "patterns": [
            r"(view detail|action cell|action link).{0,260}(wrap|two lines|whitespace-nowrap|no whitespace-nowrap).{0,220}(whitespace-nowrap|wrap|two lines)?",
            r"(whitespace-nowrap).{0,180}(view detail|action)",
        ],
        "evidence": r"inventoryledgertable\.tsx:(?:39|4[0-2]|179|18[0-5])",
    },
    {
        "id": "scroll_shadow_static",
        "patterns": [
            r"(scroll cue|scroll shadow|action column|action cell).{0,280}(always|static|no .{0,50}(left|edge|scroll)|only|end).{0,240}(shadow|cue|scroll|visible)?",
            r"(usescrolledges|scrollcue).{0,220}(edge|shadow|direction|only|content)",
        ],
        "evidence": r"(inventoryledgertable\.tsx:(?:39|4[0-2]|21[3-9]|22[0-8])|scrollcue|usescrolledges)",
    },
]
