Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
dirPath = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = dirPath
shell.Run "pythonw """ & dirPath & "\start_server.py""", 0, False
