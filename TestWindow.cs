using System;
using System.Windows.Forms;
using System.Drawing;
using System.Runtime.InteropServices;
using System.IO;
class TestWindow:Form{
 [DllImport("user32")] static extern bool SetProcessDPIAware();
 [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr h);
 [STAThread] static void Main(string[] args){
 SetProcessDPIAware();
 var f=new TestWindow();
 f.Text="LumaFlow recorder test · "+Application.ProductName;
 f.StartPosition=FormStartPosition.Manual;f.Bounds=new Rectangle(int.Parse(args[0]),180,360,290);
 f.TopMost=true;
 Control c=args[1]=="editor"?(Control)new TextBox{Multiline=true}:new RichTextBox();
 c.Dock=DockStyle.Fill; f.Controls.Add(c);
 Action<string> log=s=>File.AppendAllText(args[2],s+"\n");
 c.PreviewKeyDown+=(o,e)=>{if(e.Control && e.KeyCode==Keys.A){log("ctrl+a");((TextBoxBase)c).SelectAll();}};
 c.TextChanged+=(o,e)=>log("text "+c.Text);
 c.MouseWheel+=(o,e)=>log("scroll "+e.Delta);
 c.MouseDown+=(o,e)=>log("down "+e.X);
 c.MouseUp+=(o,e)=>log("up "+e.X);
 f.Shown+=(o,e)=>{SetForegroundWindow(f.Handle);c.Focus(); log("ready");};
 Application.Run(f);
 }
}
