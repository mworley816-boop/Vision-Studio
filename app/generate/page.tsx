import {DeviceStudio} from '../../components/DeviceStudio';
export default function GeneratePage(){
 return <main className="devicePage"><a href="/cloud">← Vision Studio</a>
  <h1>Video &amp; voice</h1>
  <DeviceStudio/>
  <p>No paid generation. Use the local models only on hardware you control. Data and electricity costs may apply.</p>
  <details><summary>Models and software</summary><p>Kokoro, Depth Anything V2 Small and Transformers.js · <a href="/studio-ai/Apache-2.0.txt">Apache 2.0</a>. ONNX Runtime Web · <a href="/licenses/onnxruntime.txt">MIT</a>.</p></details>
 </main>
}
