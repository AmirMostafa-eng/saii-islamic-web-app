package tilawa.poc

import ai.onnxruntime.*
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.nio.LongBuffer

// ---- Exact ports of packages/sdk/src/{wav,audio,fbank,listener}.ts. StrictMath = fdlibm, as V8's Math.sin/cos/log/exp/pow. ----

object Wav {
    class Audio(val sampleRate: Int, val samples: FloatArray)
    fun decode(b: ByteArray): Audio {
        val v = ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN)
        fun tag(o: Int) = String(b, o, 4, Charsets.ISO_8859_1)
        require(tag(0) == "RIFF" && tag(8) == "WAVE") { "Not a RIFF/WAVE file" }
        var format = 0; var channels = 0; var rate = 0; var bits = 0
        var o = 12
        while (o + 8 <= b.size) {
            val id = tag(o); val size = v.getInt(o + 4).toLong() and 0xffffffffL; val body = o + 8
            if (id == "fmt ") {
                format = v.getShort(body).toInt() and 0xffff; channels = v.getShort(body + 2).toInt() and 0xffff
                rate = v.getInt(body + 4); bits = v.getShort(body + 14).toInt() and 0xffff
                if (format == 0xfffe) format = v.getShort(body + 24).toInt() and 0xffff
            } else if (id == "data") {
                val width = bits / 8
                val n = (minOf(size, (b.size - body).toLong()) / (width * channels)).toInt()
                val out = FloatArray(n)
                fun read(p: Int): Double = when {
                    format == 3 -> v.getFloat(p).toDouble()
                    bits == 16 -> v.getShort(p) / 32768.0
                    bits == 32 -> v.getInt(p) / 2147483648.0
                    bits == 24 -> (((b[p].toInt() and 255) or ((b[p + 1].toInt() and 255) shl 8) or (b[p + 2].toInt() shl 16)) / 8388608.0)
                    else -> ((b[p].toInt() and 255) - 128) / 128.0
                }
                for (i in 0 until n) {
                    var s = 0.0
                    for (c in 0 until channels) s += read(body + (i * channels + c) * width)
                    out[i] = (s / channels).toFloat()
                }
                return Audio(rate, out)
            }
            o = (body + size + (size and 1L)).toInt()
        }
        error("WAV has no data chunk")
    }
}

class Resampler(val from: Int, val to: Int) {
    private val ratio = from.toDouble() / to
    private val cutoff = minOf(1.0, to.toDouble() / from) * 0.95
    private var history = FloatArray(0)
    private var pos = 0.0
    private val TAPS = 16
    fun push(input: FloatArray): FloatArray {
        if (from == to) return input
        val buf = FloatArray(history.size + input.size)
        history.copyInto(buf); input.copyInto(buf, history.size)
        val taps = Math.ceil(TAPS / cutoff).toInt()
        val out = ArrayList<Float>()
        while (pos + taps < buf.size) {
            val c = Math.floor(pos).toInt()
            var s = 0.0; var norm = 0.0
            for (k in c - taps + 1..c + taps) {
                val x = (k - pos) * cutoff
                val w = 0.5 + 0.5 * StrictMath.cos(Math.PI * (k - pos) / (taps + 1))
                val h = (if (x == 0.0) 1.0 else StrictMath.sin(Math.PI * x) / (Math.PI * x)) * w
                norm += h
                if (k >= 0) s += buf[k] * h
            }
            out.add((s / norm).toFloat())
            pos += ratio
        }
        val keep = maxOf(0, Math.floor(pos).toInt() - taps)
        history = buf.copyOfRange(keep, buf.size)
        pos -= keep
        return out.toFloatArray()
    }
    fun flush(): FloatArray {
        val taps = Math.ceil(TAPS / cutoff).toInt()
        return if (from == to) FloatArray(0) else push(FloatArray(taps + 1))
    }
}

object Fb {
    const val SR = 16000; const val WIN = 400; const val HOP = 160; const val NFFT = 512; const val MELS = 80
    const val EPS = 1.1920928955078125e-7
    fun mel(hz: Double) = 1127 * StrictMath.log(1 + hz / 700)
}

class Fbank {
    private val povey = DoubleArray(Fb.WIN) { i -> StrictMath.pow(0.5 - 0.5 * StrictMath.cos((2 * Math.PI * i) / (Fb.WIN - 1)), 0.85) }
    private val starts = IntArray(Fb.MELS); private val ends = IntArray(Fb.MELS)
    private val weights: DoubleArray
    private val cosT = DoubleArray(Fb.NFFT / 2) { k -> StrictMath.cos((-2 * Math.PI * k) / Fb.NFFT) }
    private val sinT = DoubleArray(Fb.NFFT / 2) { k -> StrictMath.sin((-2 * Math.PI * k) / Fb.NFFT) }
    private val reversed = IntArray(Fb.NFFT) { i -> var r = 0; var b = 1; var x = i; while (b < Fb.NFFT) { r = (r shl 1) or (x and 1); b = b shl 1; x = x shr 1 }; r }
    private var pending = FloatArray(0)
    private val re = DoubleArray(Fb.NFFT); private val im = DoubleArray(Fb.NFFT)

    init {
        val hi0 = Fb.SR / 2.0 - 400
        val lo = Fb.mel(20.0); val hi = Fb.mel(hi0)
        val step = (hi - lo) / (Fb.MELS + 1)
        val all = ArrayList<Double>()
        for (m in 0 until Fb.MELS) {
            val l = lo + m * step; val c = lo + (m + 1) * step; val r = lo + (m + 2) * step
            var first = -1; var count = 0
            for (k in 0 until Fb.NFFT / 2) {
                val f = Fb.mel((k.toDouble() * Fb.SR) / Fb.NFFT)
                val v = minOf((f - l) / (c - l), (r - f) / (r - c))
                if (v > 0) { if (first < 0) first = k; all.add(v); count++ }
            }
            starts[m] = if (first < 0) 0 else first; ends[m] = starts[m] + count
        }
        weights = all.toDoubleArray()
    }

    private fun fft() {
        val n = Fb.NFFT
        for (i in 0 until n) { val j = reversed[i]; if (i < j) { val r = re[i]; re[i] = re[j]; re[j] = r } }
        var a = 0
        while (a < n) { val xr = re[a + 1]; re[a + 1] = re[a] - xr; re[a] += xr; a += 2 }
        run {
            val wr = cosT[n / 4]; val wi = sinT[n / 4]
            var a2 = 0
            while (a2 < n) {
                val b = a2 + 2; val xr = re[b]; re[b] = re[a2] - xr; re[a2] += xr
                val c = a2 + 1; val e = a2 + 3
                val yr = re[e] * wr; val yi = re[e] * wi
                re[e] = re[c] - yr; im[e] = -yi; re[c] += yr; im[c] = yi
                a2 += 4
            }
        }
        var len = 8
        while (len < n) {
            val half = len shr 1; val stride = n / len
            var a3 = 0
            while (a3 < n) {
                val b = a3 + half; val xr = re[b]; val xi = im[b]
                re[b] = re[a3] - xr; im[b] = im[a3] - xi; re[a3] += xr; im[a3] += xi
                a3 += len
            }
            for (k in 1 until half) {
                val wr = cosT[k * stride]; val wi = sinT[k * stride]
                var a4 = k
                while (a4 < n) {
                    val b = a4 + half
                    val xr = re[b] * wr - im[b] * wi
                    val xi = re[b] * wi + im[b] * wr
                    re[b] = re[a4] - xr; im[b] = im[a4] - xi; re[a4] += xr; im[a4] += xi
                    a4 += len
                }
            }
            len = len shl 1
        }
        val half = n shr 1
        re[0] += re[half]; im[0] += im[half]
        for (a5 in 1 until half) {
            val b = a5 + half; val wr = cosT[a5]; val wi = sinT[a5]
            re[a5] += re[b] * wr - im[b] * wi
            im[a5] += re[b] * wi + im[b] * wr
        }
    }

    fun push(samples: FloatArray): List<FloatArray> {
        val buf = FloatArray(pending.size + samples.size)
        pending.copyInto(buf); samples.copyInto(buf, pending.size)
        val out = ArrayList<FloatArray>()
        var off = 0
        while (off + Fb.WIN <= buf.size) {
            java.util.Arrays.fill(re, Fb.WIN, Fb.NFFT, 0.0); java.util.Arrays.fill(im, 0.0)
            var mean = 0.0
            for (i in 0 until Fb.WIN) mean += buf[off + i]
            mean /= Fb.WIN
            var prev = buf[off] - mean
            for (i in 0 until Fb.WIN) {
                val x = buf[off + i] - mean
                re[i] = (x - 0.97 * prev) * povey[i]
                prev = x
            }
            fft()
            val frame = FloatArray(Fb.MELS)
            var w = 0
            for (m in 0 until Fb.MELS) {
                var e = 0.0
                for (k in starts[m] until ends[m]) { e += weights[w] * (re[k] * re[k] + im[k] * im[k]); w++ }
                frame[m] = StrictMath.log(maxOf(e, Fb.EPS)).toFloat()
            }
            out.add(frame)
            off += Fb.HOP
        }
        pending = buf.copyOfRange(off, buf.size)
        return out
    }
}

// ---- minimal JSON (Kotlin stdlib has none) ----
object Json {
    fun parse(s: String): Any? = P(s).value()
    private class P(val s: String) {
        var i = 0
        fun ws() { while (i < s.length && s[i].isWhitespace()) i++ }
        fun value(): Any? {
            ws()
            return when (s[i]) {
                '{' -> { i++; val m = LinkedHashMap<String, Any?>(); ws(); if (s[i] == '}') { i++; return m }
                    while (true) { ws(); val k = str(); ws(); i++; m[k] = value(); ws(); if (s[i++] == '}') break }; m }
                '[' -> { i++; val l = ArrayList<Any?>(); ws(); if (s[i] == ']') { i++; return l }
                    while (true) { l.add(value()); ws(); if (s[i++] == ']') break }; l }
                '"' -> str()
                't' -> { i += 4; true }; 'f' -> { i += 5; false }; 'n' -> { i += 4; null }
                else -> { val st = i; while (i < s.length && (s[i].isDigit() || s[i] in "+-.eE")) i++; s.substring(st, i).toDouble() }
            }
        }
        fun str(): String {
            i++; val sb = StringBuilder()
            while (s[i] != '"') {
                if (s[i] == '\\') { i++; when (s[i]) { 'n' -> sb.append('\n'); 'u' -> { sb.append(s.substring(i + 1, i + 5).toInt(16).toChar()); i += 4 }; else -> sb.append(s[i]) } } else sb.append(s[i])
                i++
            }
            i++; return sb.toString()
        }
    }
}

class StateSpec(val name: String, val shape: LongArray, val int64: Boolean)
class Manifest(val id: String, val inventory: String, val tokens: String, val sampleRate: Int, val frameMs: Int,
               val mels: Int, val padValue: Float, val window: Int, val shift: Int, val states: List<StateSpec>, val file: String) {
    companion object {
        @Suppress("UNCHECKED_CAST")
        fun load(f: File): Manifest {
            val j = Json.parse(f.readText(Charsets.UTF_8)) as Map<String, Any?>
            val fb = j["fbank"] as Map<String, Any?>
            val st = (j["states"] as List<Map<String, Any?>>).map { s ->
                StateSpec(s["name"] as String, (s["shape"] as List<Double>).map { it.toLong() }.toLongArray(), s["dtype"] == "int64") }
            return Manifest(j["id"] as String, j["inventory"] as String, j["tokens"] as String, (j["sampleRate"] as Double).toInt(),
                (j["frameMs"] as Double).toInt(), (fb["mels"] as Double).toInt(), (fb["padValue"] as Double).toFloat(),
                (j["window"] as Double).toInt(), (j["shift"] as Double).toInt(), st, j["file"] as String)
        }
    }
}

class Phoneme(val p: String, val start: Int, var end: Int, var conf: Double)
class Posteriors(val k: Int, val startFrame: Int, val nFrames: Int, val ids: IntArray, val probs: DoubleArray)
class Evidence(val phonemes: List<Phoneme>, val posteriors: Posteriors)

private fun round4(x: Double) = Math.floor(x * 1e4 + 0.5) / 1e4   // JS Math.round

/** ort Java API = same on Android (onnxruntime-android AAR). */
class Listener(private val m: Manifest, private val session: OrtSession, private val env: OrtEnvironment, private val k: Int = 5) {
    private val fbank = Fbank()
    private val vocab = m.tokens.length + 1
    private var resampler: Resampler? = null
    private class St(val f: FloatArray?, val l: LongArray?, val dims: LongArray)
    private var states: Map<String, St> = m.states.associate { s ->
        val n = s.shape.fold(1L) { a, b -> a * b }.toInt()
        s.name to (if (s.int64) St(null, LongArray(n), s.shape) else St(FloatArray(n), null, s.shape)) }
    private var feats = ArrayList<FloatArray>()
    private var consumed = 0
    var fbankFrames = 0; private set
    private var outFrames = 0; private var emitted = 0; private var prev = 0
    private var open: Phoneme? = null
    private var carried = false
    private var done = ArrayList<Phoneme>()
    private var ids = ArrayList<Int>(); private var probs = ArrayList<Double>()
    val logProbs = ArrayList<FloatArray>()   // captured for comparison
    var modelNanos = 0L; var windows = 0

    private fun step(window: List<FloatArray>, keep: Int) {
        val x = FloatArray(m.window * m.mels)
        window.forEachIndexed { i, f -> f.copyInto(x, i * m.mels) }
        val feeds = HashMap<String, OnnxTensor>()
        feeds["x"] = OnnxTensor.createTensor(env, FloatBuffer.wrap(x), longArrayOf(1, m.window.toLong(), m.mels.toLong()))
        for ((name, s) in states) feeds[name] = if (s.f != null) OnnxTensor.createTensor(env, FloatBuffer.wrap(s.f), s.dims) else OnnxTensor.createTensor(env, LongBuffer.wrap(s.l!!), s.dims)
        val t0 = System.nanoTime()
        val res = session.run(feeds)
        modelNanos += System.nanoTime() - t0; windows++
        val newStates = HashMap<String, St>()
        for (s in m.states) {
            val t = res.get("new_${s.name}").get() as OnnxTensor
            newStates[s.name] = if (s.int64) { val a = LongArray(t.longBuffer.remaining()); t.longBuffer.get(a); St(null, a, t.info.shape) }
            else { val a = FloatArray(t.floatBuffer.remaining()); t.floatBuffer.get(a); St(a, null, t.info.shape) }
        }
        val lpT = res.get("log_probs").get() as OnnxTensor
        val lp = FloatArray(lpT.floatBuffer.remaining()); lpT.floatBuffer.get(lp)
        res.close(); feeds.values.forEach { it.close() }
        states = newStates
        logProbs.add(lp)
        val n = minOf(keep, lp.size / vocab)
        for (t in 0 until n) {
            // topK exactly as listener.ts
            val best = ArrayList<IntArray>(); val bv = ArrayList<Float>()
            for (i in 0 until vocab) {
                val v = lp[t * vocab + i]
                if (best.size < k || v > bv[bv.size - 1]) {
                    var j = if (best.size < k) best.size else k - 1
                    if (best.size < k) { best.add(intArrayOf(i)); bv.add(v) }
                    while (j > 0 && bv[j - 1] < v) { best[j] = best[j - 1]; bv[j] = bv[j - 1]; j-- }
                    best[j] = intArrayOf(i); bv[j] = v
                }
            }
            for (q in 0 until k) { ids.add(best[q][0]); probs.add(round4(StrictMath.exp(bv[q].toDouble()))) }
            val id = best[0][0]; val p = round4(StrictMath.exp(bv[0].toDouble()))
            val frame = outFrames + t
            val o = open
            if (id != 0 && id == prev && o != null) { o.end = frame; o.conf = maxOf(o.conf, p) }
            else if (!(id != 0 && id == prev && carried)) {
                if (o != null) done.add(o)
                open = if (id != 0) Phoneme(m.tokens[id - 1].toString(), frame, frame, p) else null
                carried = false
            }
            if (id != prev) carried = false
            prev = id
        }
        outFrames += n
        open?.let { done.add(it); open = null; carried = true }
    }

    private fun flush(final: Boolean): Evidence? {
        if (final) open?.let { done.add(it); open = null }
        val until = open?.start ?: outFrames
        if (until <= emitted && done.isEmpty()) return null
        val n = until - emitted
        val e = Evidence(done, Posteriors(k, emitted, n, ids.subList(0, n * k).toIntArray(), probs.subList(0, n * k).toDoubleArray()))
        ids = ArrayList(ids.subList(n * k, ids.size)); probs = ArrayList(probs.subList(n * k, probs.size))
        done = ArrayList(); emitted = until
        return e
    }

    private fun drain() {
        while (feats.size - consumed >= m.window) {
            step(feats.subList(consumed, consumed + m.window), Int.MAX_VALUE)
            consumed += m.shift
        }
        if (consumed > 4 * m.window) { feats = ArrayList(feats.subList(consumed, feats.size)); consumed = 0 }
    }

    fun push(samples0: FloatArray, sampleRate: Int): Evidence? {
        var samples = samples0
        if (sampleRate != m.sampleRate) {
            if (resampler == null || resampler!!.from != sampleRate) resampler = Resampler(sampleRate, m.sampleRate)
            samples = resampler!!.push(samples)
        }
        val f = fbank.push(samples)
        fbankFrames += f.size; feats.addAll(f)
        drain()
        return flush(false)
    }

    fun end(): Evidence? {
        resampler?.let { val f = fbank.push(it.flush()); fbankFrames += f.size; feats.addAll(f) }
        val total = (Math.floorDiv(fbankFrames - 7, 2) + 1) / 2
        val pad = FloatArray(m.mels) { m.padValue }
        while (outFrames < total) {
            while (feats.size - consumed < m.window) feats.add(pad)
            step(feats.subList(consumed, consumed + m.window), total - outFrames)
            consumed += m.shift
        }
        return flush(true)
    }
}

fun f32le(a: FloatArray): ByteArray { val b = ByteBuffer.allocate(a.size * 4).order(ByteOrder.LITTLE_ENDIAN); a.forEach { b.putFloat(it) }; return b.array() }
fun esc(s: String) = s.replace("\\", "\\\\").replace("\"", "\\\"")

fun main(args: Array<String>) {
    val (modelDir, wavPath, outDir) = args
    File(outDir).mkdirs()
    val man = Manifest.load(File(modelDir, "manifest.json"))
    val wav = Wav.decode(File(wavPath).readBytes())
    val push = Math.round(0.02 * wav.sampleRate).toInt()
    val env = OrtEnvironment.getEnvironment()

    // 1. resample + fbank standalone
    run {
        val rs = Resampler(wav.sampleRate, 16000); val fb = Fbank()
        val pcm = ArrayList<Float>(); val frames = ArrayList<FloatArray>()
        fun take(x: FloatArray) { x.forEach { pcm.add(it) }; frames.addAll(fb.push(x)) }
        var a = 0
        while (a < wav.samples.size) { take(rs.push(wav.samples.copyOfRange(a, minOf(a + push, wav.samples.size)))); a += push }
        take(rs.flush())
        File(outDir, "kt_pcm16k.f32").writeBytes(f32le(pcm.toFloatArray()))
        File(outDir, "kt_fbank.f32").writeBytes(f32le(frames.flatMap { it.toList() }.toFloatArray()))
        println("input ${wav.samples.size} @ ${wav.sampleRate} -> 16k samples ${pcm.size} fbank frames ${frames.size}")
    }

    // 2. listener, repeated for warm timing; first pass is written
    val so = OrtSession.SessionOptions().apply { setIntraOpNumThreads(1); setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT) }
    val tLoad = System.nanoTime()
    val session = env.createSession(File(modelDir, man.file).path, so)
    val loadMs = (System.nanoTime() - tLoad) / 1e6
    val audioSec = wav.samples.size.toDouble() / wav.sampleRate
    for (pass in 0 until 3) {
        val l = Listener(man, session, env)
        val chunks = ArrayList<Evidence>()
        val t0 = System.nanoTime()
        var a = 0
        while (a < wav.samples.size) { l.push(wav.samples.copyOfRange(a, minOf(a + push, wav.samples.size)), wav.sampleRate)?.let { chunks.add(it) }; a += push }
        l.end()?.let { chunks.add(it) }
        val ms = (System.nanoTime() - t0) / 1e6
        println("pass $pass: listener ${"%.0f".format(ms)} ms (model ${"%.0f".format(l.modelNanos / 1e6)} ms, ${l.windows} windows), RTF ${"%.3f".format(ms / 1000 / audioSec)}, session load ${"%.0f".format(loadMs)} ms")
        if (pass == 0) {
            File(outDir, "kt_logprobs.f32").writeBytes(f32le(l.logProbs.flatMap { it.toList() }.toFloatArray()))
            val sb = StringBuilder("{\"inventory\":\"${man.inventory}\",\"frameMs\":${man.frameMs},\"windows\":${l.windows},\"chunks\":[")
            chunks.forEachIndexed { ci, c ->
                if (ci > 0) sb.append(',')
                sb.append("{\"phonemes\":[")
                c.phonemes.forEachIndexed { i, p -> if (i > 0) sb.append(','); sb.append("{\"p\":\"${esc(p.p)}\",\"start\":${p.start},\"end\":${p.end},\"conf\":${p.conf}}") }
                val po = c.posteriors
                sb.append("],\"posteriors\":{\"k\":${po.k},\"startFrame\":${po.startFrame},\"nFrames\":${po.nFrames},\"ids\":[${po.ids.joinToString(",")}],\"probs\":[${po.probs.joinToString(",")}]}}")
            }
            sb.append("]}")
            File(outDir, "kt_evidence.json").writeText(sb.toString(), Charsets.UTF_8)
        }
    }
}
