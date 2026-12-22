"use client";
import Link from "next/link";
import {useRef,useState,useEffect} from "react";
import {ChevronDown,Flower,Menu,X,Globe2,ArrowUpRight} from "lucide-react";
import {useAuth} from "@/lib/auth/context";
import "./navigation.css";

export const categories=["wedding","celebrations","corporate","spiritual"];
export function SiteHeader({hindi=false,toggle}:{hindi?:boolean;toggle?:()=>void}){
const [open,setOpen]=useState("");
const [drawer,setDrawer]=useState(false);
const header=useRef<HTMLElement>(null);
const {isAuthenticated}=useAuth();
function close(){setDrawer(false);setOpen("")}
useEffect(()=>{
function outside(e:Event){if(!header.current?.contains(e.target as Node))close()}
document.addEventListener("pointerdown",outside);
document.addEventListener("focusin",outside);
return ()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("focusin",outside)}
},[])
const t=(en:string,hi:string)=>hindi?hi:en;
const groups:[string,string[][]][]=[
[t("Product","सुविधाएँ"),[["/#features",t("Features","विशेषताएँ")],["/#guide",t("How it works","कैसे काम करता है")],["/#demo",t("Guest demo","डेमो")],["/#faq",t("FAQs","सवाल-जवाब")],["/contact",t("Contact","संपर्क")]]],
[t("Events","आयोजन"),categories.map((slug,i)=>["/events?type="+slug,t(["Weddings","Celebrations","Corporate events","Spiritual events"][i],["विवाह","उत्सव","कॉर्पोरेट","धार्मिक"][i])])]
];
return <header className="siteNav" ref={header} onKeyDown={e=>{if(e.key==="Escape"){header.current?.querySelector<HTMLButtonElement>(drawer?".drawerToggle":"nav button[aria-expanded=true]")?.focus();close()}}}>
<div>
<Link href="/" className="wordmark" onClick={close}><Flower/>Nimantran<span>AI</span></Link>
<button className="drawerToggle" aria-label={t("Menu","मेनू")} aria-expanded={drawer} onClick={()=>drawer?close():setDrawer(true)}>{drawer?<X/>:<Menu/>}</button>
<nav className={drawer?"expanded":""}>
{groups.map(([title,items])=><div key={title}><button aria-expanded={open===title} onClick={()=>setOpen(open===title?"":title)}>{title}<ChevronDown size={15}/></button>
{open===title&&<div>{items.map(([url,label])=><Link onClick={close} href={url} key={url}>{label}</Link>)}</div>}</div>)}
<Link href="/#templates" onClick={close}>{t("Templates","डिज़ाइन")}</Link>
<Link href={hindi?"/pricing?lang=hi":"/pricing"} onClick={close}>{t("Pricing","प्लान")}</Link>
</nav>
<aside>{toggle&&<button onClick={()=>{close();toggle()}}><Globe2 size={17}/>{hindi?"EN":"हिंदी"}</button>}
{!isAuthenticated&&<Link onClick={close} href="/login">{t("Log in","लॉगिन")}</Link>}
<Link onClick={close} className="startLink" href={isAuthenticated?"/dashboard":"/signup"}>{isAuthenticated?t("Dashboard","डैशबोर्ड"):t("Get started","शुरू करें")}<ArrowUpRight size={17}/></Link></aside>
</div></header>
}
