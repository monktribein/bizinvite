import Link from "next/link";
import {SITE_CONTENT} from "@/content/site";
import {WhatsAppSupportWidget} from "./WhatsAppSupportWidget";
export function SiteFooter({hindi=false}:{hindi?:boolean}){
const {contact,nav}=SITE_CONTENT;
return <><footer className="bg-[var(--deep)] text-white border-t border-white/15">
<div className="w-[90%] max-w-7xl mx-auto py-14 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 text-sm">
<div><b className="text-xl">NimantranAI</b><p className="mt-3 text-white/75">© {new Date().getFullYear()} NimantranAI by Bizwoke Nova</p></div>
<div className="grid gap-2"><b>{hindi?"सुविधाएँ":"Product"}</b>{nav.map((n,i)=><Link key={n.href} href={n.href}>{hindi?["विशेषताएँ","आयोजन","प्रक्रिया","प्लान","सवाल-जवाब","संपर्क"][i]:n.label}</Link>)}<Link href="/#templates">{hindi?"डिज़ाइन":"Templates"}</Link></div>
<div className="flex flex-col gap-2"><b>{hindi?"जानकारी":"Resources"}</b><Link href="/login">{hindi?"लॉगिन":"Organizer login"}</Link><Link href="/privacy">{hindi?"गोपनीयता":"Privacy policy"}</Link><Link href="/terms">{hindi?"शर्तें":"Terms of service"}</Link></div>
<div className="flex flex-col gap-2"><b>{hindi?"संपर्क":"Contact"}</b><a href={"mailto:"+contact.email}>{contact.email}</a><a href={"tel:"+contact.phone.replaceAll(" ","")}>{contact.phone}</a>{contact.address}<br/>{contact.hours}</div>
</div></footer><WhatsAppSupportWidget hindi={hindi}/></>
}
