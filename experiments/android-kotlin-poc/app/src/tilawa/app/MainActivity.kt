package tilawa.app

// The recitation screen: the same layout as the quranlab-test page (header card with the surah name, the page
// stepper, start/stop and the status line; the mushaf page with the text revealed word by word; the mistakes list),
// built with plain Android views. Pure Kotlin, no WebView.

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.UnderlineSpan
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import tilawa.poc.Json
import tilawa.reveal.RevealAction
import tilawa.reveal.RevealWord
import java.io.File
import java.util.concurrent.Executors

private const val PAPER = 0xFFFBF7EF.toInt()
private const val GOLD = 0xFFB8862F.toInt()
private const val PRIMARY = 0xFF123B2E.toInt()
private const val INK = 0xFF1C1C1C.toInt()
private const val MUTED = 0xFF6B6B6B.toInt()
private const val HIGH = 0xFFF1EBE0.toInt()
private const val LAST_PAGE = 604

private fun mp(x: Any?): Map<String, Any?> = x as Map<String, Any?>
private fun ls(x: Any?): List<Any?> = x as List<Any?>
private fun inum(x: Any?): Int = (x as Double).toInt()

class MainActivity : Activity() {
    private val ui = Handler(Looper.getMainLooper())
    private val pool = Executors.newSingleThreadExecutor()
    private lateinit var live: Live

    private var page = 1
    private var startAyah = 0
    private var said: RevealWord? = null
    private val blocked = HashSet<String>()
    private val mistakes = ArrayList<String>()

    private val ayahs = HashMap<Int, HashMap<Int, String>>()
    private val surahNames = HashMap<Int, String>()
    private var pages: List<IntArray> = emptyList()
    private var loaded = false

    private lateinit var status: TextView
    private lateinit var startButton: Button
    private lateinit var pageLabel: TextView
    private lateinit var titleLabel: TextView
    private lateinit var mushafHead: TextView
    private lateinit var mushafBox: LinearLayout
    private lateinit var mistakesButton: Button
    private lateinit var mistakesBox: LinearLayout
    private lateinit var infoLabel: TextView

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        live = Live(
            assets, File(filesDir.absolutePath), { r -> ui.post(r) },
            { s -> status.text = s },
            { a -> onAction(a) },
            { m -> addMistake(m) },
            { i -> infoLabel.text = i },
        )

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(14), dp(14), dp(28))
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            setBackgroundColor(0xFFF6F1E7.toInt())
        }
        val scroll = ScrollView(this).apply { addView(root) }
        setContentView(scroll)

        // ---- header card ----
        val header = card()
        root.addView(header, lp())

        val top = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        titleLabel = TextView(this).apply {
            textSize = 19f
            setTextColor(PRIMARY)
            setTypeface(Typeface.createFromAsset(assets, "surah_names.ttf"), Typeface.BOLD)
            text = "المصحف"
        }
        top.addView(titleLabel, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        val stepper = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val next = smallButton("›") { setPage(page + 1) }
        pageLabel = TextView(this).apply {
            textSize = 12f
            setTextColor(MUTED)
            gravity = Gravity.CENTER
            setPadding(dp(8), 0, dp(8), 0)
        }
        val prev = smallButton("‹") { setPage(page - 1) }
        stepper.addView(next)
        stepper.addView(pageLabel)
        stepper.addView(prev)
        top.addView(stepper)
        header.addView(top)

        startButton = Button(this).apply {
            text = "ابدأ"
            textSize = 15f
            setTextColor(Color.WHITE)
            background = rounded(PRIMARY, dp(24))
            setOnClickListener { toggle() }
        }
        header.addView(startButton, lp(topMargin = 10, height = 46))

        status = TextView(this).apply {
            text = "بيجهّز…"
            textSize = 11.5f
            setTextColor(MUTED)
            minLines = 2
            setPadding(0, dp(8), 0, 0)
        }
        header.addView(status)

        // ---- mushaf card ----
        val mushaf = card(topMargin = 12)
        root.addView(mushaf, lp())
        mushafHead = TextView(this).apply {
            textSize = 11f
            setTextColor(MUTED)
            setPadding(0, 0, 0, dp(10))
        }
        mushaf.addView(mushafHead)
        mushafBox = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        mushaf.addView(mushafBox)

        // ---- mistakes card ----
        val mis = card(topMargin = 12)
        root.addView(mis, lp())
        mistakesButton = Button(this).apply {
            text = "إظهار الأخطاء"
            textSize = 13f
            setTextColor(PRIMARY)
            background = rounded(HIGH, dp(14))
            setOnClickListener {
                mistakesBox.visibility = if (mistakesBox.visibility == View.VISIBLE) View.GONE else View.VISIBLE
            }
        }
        mis.addView(mistakesButton, lp(height = 44))
        mistakesBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(0, dp(8), 0, 0)
        }
        mis.addView(mistakesBox)

        infoLabel = TextView(this).apply {
            textSize = 10f
            setTextColor(MUTED)
            gravity = Gravity.CENTER
            setPadding(0, dp(14), 0, 0)
        }
        root.addView(infoLabel)

        loadData()
    }

    // ---------------- views ----------------

    private fun lp(topMargin: Int = 0, height: Int = LinearLayout.LayoutParams.WRAP_CONTENT) =
        LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, if (height > 0) dp(height) else height).apply {
            this.topMargin = dp(topMargin)
        }

    private fun rounded(color: Int, radius: Int): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        cornerRadius = radius.toFloat()
        setColor(color)
    }

    private fun card(topMargin: Int = 0): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(12), dp(12), dp(12), dp(12))
        background = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(18).toFloat()
            setColor(PAPER)
            setStroke(dp(1), 0x4DB8862F)
        }
        layoutParams = lp(topMargin)
    }

    private fun smallButton(label: String, onTap: () -> Unit): Button = Button(this).apply {
        text = label
        textSize = 15f
        setTextColor(GOLD)
        minWidth = 0
        minimumWidth = 0
        setPadding(dp(10), 0, dp(10), 0)
        background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.TRANSPARENT)
            setStroke(dp(1), GOLD)
        }
        layoutParams = LinearLayout.LayoutParams(dp(34), dp(34))
        setOnClickListener { onTap() }
    }

    // ---------------- data ----------------

    private fun loadData() {
        pool.execute {
            try {
                val q = mp(Json.parse(assets.open("quran-uthmani.json").bufferedReader().use { it.readText() }))
                for (v in ls(q["quran"])) {
                    val m = mp(v)
                    val s = inum(m["chapter"])
                    val a = inum(m["verse"])
                    ayahs.getOrPut(s) { HashMap() }[a] = m["text"] as String
                }
                for (v in ls(Json.parse(assets.open("surahs.json").bufferedReader().use { it.readText() }))) {
                    val m = mp(v)
                    surahNames[inum(m["number"])] = m["name_arabic"] as String
                }
                val p = mp(Json.parse(assets.open("madani-pages-v1.json").bufferedReader().use { it.readText() }))
                pages = ls(p["pages"]).map { row -> ls(row).map { inum(it) }.toIntArray() }
                loaded = true
                ui.post { render() }
                live.prepare()
            } catch (t: Throwable) {
                ui.post { status.text = "مشكلة في البيانات: ${t.message}" }
            }
        }
    }

    private fun range(): IntArray = if (page in 1..pages.size) pages[page - 1] else intArrayOf(1, 1, 1, 7)

    private fun setPage(next: Int) {
        if (live.recording) return
        page = next.coerceIn(1, LAST_PAGE)
        startAyah = 0
        said = null
        blocked.clear()
        render()
    }

    private fun arabicDigits(n: Int): String = n.toString().map { c ->
        if (c in '0'..'9') "٠١٢٣٤٥٦٧٨٩"[c - '0'] else c
    }.joinToString("")

    private fun visible(ayah: Int, word: Int): Boolean {
        val s = said ?: return false
        if (blocked.contains("$ayah:$word")) return false
        if (ayah < s.ayah) return true
        if (ayah == s.ayah) return word <= s.word
        return false
    }

    private fun render() {
        if (!loaded) return
        val r = range()
        val surah = r[0]
        val title = surahNames[surah] ?: "المصحف"
        titleLabel.text = title
        pageLabel.text = "الصفحة ${arabicDigits(page)}"
        mushafHead.text = "$title  ·  الصفحة ${arabicDigits(page)} من ${arabicDigits(LAST_PAGE)}"
        if (startAyah == 0) startAyah = r[1]

        mushafBox.removeAllViews()
        val mushafFont = Typeface.create("serif", Typeface.NORMAL)
        for (s in r[0]..r[2]) {
            val from = if (s == r[0]) r[1] else 1
            val to = if (s == r[2]) r[3] else (ayahs[s]?.keys?.maxOrNull() ?: 0)
            for (a in from..to) {
                val text = ayahs[s]?.get(a) ?: continue
                val words = text.split(" ")
                val sb = SpannableStringBuilder()
                for ((i, w) in words.withIndex()) {
                    val start = sb.length
                    sb.append(w)
                    sb.append(if (i == words.size - 1) " ۝${arabicDigits(a)} " else " ")
                    if (!visible(a, i + 1)) {
                        sb.setSpan(ForegroundColorSpan(Color.TRANSPARENT), start, sb.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                    } else if (said != null && said!!.ayah == a && said!!.word == i + 1) {
                        sb.setSpan(UnderlineSpan(), start, start + w.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                        sb.setSpan(ForegroundColorSpan(PRIMARY), start, start + w.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                    }
                }
                val tv = TextView(this).apply {
                    this.text = sb
                    textSize = 24f
                    typeface = mushafFont
                    setTextColor(INK)
                    gravity = Gravity.RIGHT
                    setLineSpacing(0f, 1.9f)
                    setPadding(0, dp(6), 0, dp(6))
                    setOnClickListener {
                        if (live.recording) return@setOnClickListener
                        startAyah = a
                        status.text = if (a == r[3]) "الآية الأخيرة في الصفحة، اختار آية قبلها" else "هتبدأ من الآية ${arabicDigits(a)}"
                        render()
                    }
                }
                if (!live.recording && a == startAyah) {
                    tv.background = GradientDrawable().apply {
                        shape = GradientDrawable.RECTANGLE
                        cornerRadius = dp(8).toFloat()
                        setColor(0x14B8862F)
                    }
                }
                mushafBox.addView(tv)
            }
        }
        startButton.text = if (live.recording) "توقف" else "ابدأ"
        mistakesButton.text = if (mistakes.isEmpty()) "إظهار الأخطاء" else "إظهار الأخطاء (${arabicDigits(mistakes.size)})"
    }

    // ---------------- engine wiring ----------------

    private fun onAction(a: RevealAction) {
        a.said?.let { s ->
            val parts = s.split(":")
            if (parts.size == 2) said = RevealWord(parts[0].toInt(), parts[1].toInt())
        }
        when (a.kind) {
            "reject", "retract" -> a.word?.let { blocked.add(it) }
            "settle", "back" -> a.word?.let { blocked.remove(it) }
        }
        if (a.kind == "settle" || a.kind == "back") {
            val w = a.word ?: ""
            status.text = "سمع $w"
        }
        render()
    }

    private fun addMistake(line: String) {
        mistakes.add(line)
        render()
        val row = TextView(this).apply {
            text = line
            textSize = 11f
            setTextColor(INK)
            setPadding(dp(4), dp(6), dp(4), dp(6))
        }
        mistakesBox.addView(row)
    }

    private fun toggle() {
        if (live.recording) {
            live.stop()
            startButton.text = "ابدأ"
            return
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 7)
            return
        }
        if (!live.prepared) {
            status.text = "بيجهّز… جرّب تاني بعد شوية"
            live.prepare()
            return
        }
        val r = range()
        said = null
        blocked.clear()
        live.start(r[0], startAyah.coerceAtLeast(1), r[3])
        render()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 7 && grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) toggle()
        else if (requestCode == 7) status.text = "المايك مرفوض. فعّله من إعدادات التطبيق وبعدها اضغط ابدأ تاني."
    }

    override fun onDestroy() {
        super.onDestroy()
        if (live.recording) live.stop()
        pool.shutdown()
    }
}
