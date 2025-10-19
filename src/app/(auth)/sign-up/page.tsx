import { auth } from "@/lib/auth";
import { SignUpView } from "@/modules/auth/ui/views/sign-up-view";
import { HomeView } from "@/modules/home/ui/views/home-view";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { useEffect } from "react";

const Page = async () => {
    const session = await auth.api.getSession({
        headers: await headers(),
      });

      if(!!session){
        redirect("/sign-up");
      }
  
      return <SignUpView/>;


    };
  

export default Page;