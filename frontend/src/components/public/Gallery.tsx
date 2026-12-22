"use client";
import {useAuth} from "@/lib/auth/context";
import {useState,useRef} from "react";
import Link from "next/link";
import {Flower,Landmark,Building2,X,ArrowRight} from "lucide-react";
import designs from "@/content/designs.json";
type Design=typeof designs[number];

// Public illustrations use seed palettes. The authenticated renderer is authoritative.
function Invitation({design,title,hindi}:{design:Design;title:string;hindi:boolean}){
const Icon=design.category==="corporate"?Building2:design.category==="spiritual"?Landmark:Flower;
return <div className="illustration" style={{background:design.bgColor}}>
<div style={{background:design.cardColor,color:design.accentColor,outlineColor:design.borderColor}}>
<Icon size={34} strokeWidth={1.25}/>
<small>{hindi?"सादर आमंत्रण":"You’re invited"}</small>
<strong>{title}</strong>
<span>14 · 02 · 2027</span>
<small>{hindi?"जयपुर":"Jaipur, India"}</small>
</div></div>
}
export default function Gallery({hindi,initial=""}:{hindi:boolean;initial?:string}){
const [filter,setFilter]=useState(initial);
const [all,setAll]=useState(false);
const [selected,setSelected]=useState(designs[0]);
const [title,setTitle]=useState("");
const dialog=useRef<HTMLDialogElement>(null);
const {isAuthenticated}=useAuth();
const choices=designs.filter(d=>!filter||d.category===filter);
const sample=(d:Design)=>d.category==="corporate"?(hindi?"वार्षिक सम्मेलन":"Annual summit"):d.category==="spiritual"?(hindi?"सत्संग":"Evening satsang"):(hindi?"आरव और मीरा":"Aarav & Meera");
return <section id="templates" className="band">
<h2>{hindi?"निमंत्रण चुनें":"Find your invitation"}</h2>
<div className="chips">{["","wedding","corporate","spiritual"].map((item,i)=><button key={item} aria-pressed={item===filter} onClick={()=>{setFilter(item);setAll(false)}}>{(hindi?["सभी","विवाह","कॉर्पोरेट","धार्मिक"]:["All designs","Wedding","Corporate","Spiritual"])[i]}</button>)}</div>
<div className="designs">{choices.slice(0,all?undefined:3).map(d=><button key={d.slug} onClick={()=>{setTitle(sample(d));setSelected(d);dialog.current?.showModal()}}>
<Invitation design={d} title={sample(d)} hindi={hindi}/>
<b>{d.name}</b><span>{hindi?"देखें":"Preview"} →</span></button>)}</div>
{choices.length>3&&<button className="outlineBtn" onClick={()=>setAll(!all)}>{all?(hindi?"कम देखें":"Show fewer"):(hindi?"सभी देखें":"View all designs")}</button>}
<dialog ref={dialog} aria-label={selected.name}>
<button className="dismiss" aria-label={hindi?"बंद करें":"Close"} onClick={()=>dialog.current?.close()}><X/></button>
<h3>{selected.name}</h3>
<Invitation design={selected} title={title} hindi={hindi}/>
<label>{hindi?"नमूना शीर्षक":"Try a sample title"}<input value={title} maxLength={40} onChange={e=>setTitle(e.target.value)}/></label>
<p>{hindi?"नए कार्ड के लिए इसी श्रेणी में यह डिज़ाइन चुनेंगे। नमूना पाठ सहेजा नहीं जाएगा।":"We’ll suggest this design for a new card in the same category on this tab. Sample text stays here."}</p>
<Link className="solidBtn" href={isAuthenticated?"/dashboard/campaigns":"/signup"} onClick={()=>{try{sessionStorage.setItem("nimantran.design",selected.slug)}catch{ /* Manual selection remains available */ }}}>{hindi?"डिज़ाइन चुनें":"Use this template"}<ArrowRight size={16}/></Link>
</dialog>
</section>
}
