#!/bin/bash
KT=/tmp/kt/kotlinc/lib/kotlin-stdlib.jar
for v in "$@"; do
 mkdir -p /tmp/poc/out_$v/k130 /tmp/poc/out_$v/k120
 (cd /tmp/tilawa/packages/sdk && npx tsx src/bench/poc-ref.ts /tmp/poc/model /tmp/poc/wav/$v.wav /tmp/poc/out_$v 2>&1 | grep -v notice | tr '\n' ' '; echo)
 cd /tmp/poc/kt
 java -cp port.jar:/tmp/poc/lib/onnxruntime-1.30.0.jar:$KT tilawa.poc.PortKt /tmp/poc/model /tmp/poc/wav/$v.wav /tmp/poc/out_$v/k130 | tail -3
 java -cp port.jar:/tmp/poc/lib/onnxruntime-1.20.0.jar:$KT tilawa.poc.PortKt /tmp/poc/model /tmp/poc/wav/$v.wav /tmp/poc/out_$v/k120 | tail -1
 cd /tmp/tilawa/packages/sdk
 for k in js:js_evidence.json k130:k130/kt_evidence.json k120:k120/kt_evidence.json; do
  npx tsx src/bench/poc-replay.ts /tmp/poc/model /tmp/poc/out_$v/${k#*:} /tmp/poc/out_$v/r_${k%%:*} 2>&1 | grep -v notice | tr '\n' ' '; echo
 done
 echo DONE $v
done
