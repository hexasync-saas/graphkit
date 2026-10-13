"""Extract exclusively artifact-local preferred source under Linux Landlock + seccomp.

No privileges, network namespace, repository source, Python packages or downloader
are needed. Runtime imports complete before the sandbox; all subsequent file access
is confined to the installed artifact and network syscalls are refused.
"""
import ctypes
import errno
import gzip
import hashlib
import json
import os
import socket
import sys
import tarfile

artifact, forbidden_checkout_file = sys.argv[1:3]
artifact = os.path.realpath(artifact)
libc = ctypes.CDLL(None, use_errno=True)
seccomp = ctypes.CDLL("libseccomp.so.2", use_errno=True)
seccomp.seccomp_init.argtypes = [ctypes.c_uint32]
seccomp.seccomp_init.restype = ctypes.c_void_p
seccomp.seccomp_rule_add.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_int, ctypes.c_uint]
seccomp.seccomp_load.argtypes = [ctypes.c_void_p]
seccomp.seccomp_release.argtypes = [ctypes.c_void_p]
seccomp.seccomp_syscall_resolve_name.argtypes = [ctypes.c_char_p]
context = seccomp.seccomp_init(0x7FFF0000)  # SCMP_ACT_ALLOW
if not context:
    raise RuntimeError("Cannot initialize offline seccomp sandbox")
for name in (b"socket", b"socketpair", b"connect", b"accept", b"accept4", b"sendto", b"sendmsg", b"recvfrom", b"recvmsg"):
    number = seccomp.seccomp_syscall_resolve_name(name)
    if number >= 0 and seccomp.seccomp_rule_add(context, 0x00050000 | errno.EPERM, number, 0) != 0:
        raise RuntimeError("Cannot deny offline network syscall " + name.decode())
if seccomp.seccomp_load(context) != 0:
    raise RuntimeError("Cannot activate offline network denial")
seccomp.seccomp_release(context)
try:
    socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    raise RuntimeError("Offline sandbox allowed network socket")
except PermissionError:
    network_denied = True

class Ruleset(ctypes.Structure):
    _fields_ = [("handled_access_fs", ctypes.c_uint64)]

class PathBeneath(ctypes.Structure):
    _pack_ = 1
    _fields_ = [("allowed_access", ctypes.c_uint64), ("parent_fd", ctypes.c_int32)]

# ABI 1 is sufficient on the binding Linux 5.15 floor: read/write/create/remove.
access = (1 << 13) - 1
ruleset = Ruleset(access)
ruleset_fd = libc.syscall(444, ctypes.byref(ruleset), ctypes.sizeof(ruleset), 0)
if ruleset_fd < 0:
    raise RuntimeError("Landlock ruleset unavailable: errno " + str(ctypes.get_errno()))
artifact_fd = os.open(artifact, os.O_PATH | os.O_CLOEXEC)
path_rule = PathBeneath(access, artifact_fd)
if libc.syscall(445, ruleset_fd, 1, ctypes.byref(path_rule), 0) != 0:
    raise RuntimeError("Cannot confine offline files: errno " + str(ctypes.get_errno()))
if libc.prctl(38, 1, 0, 0, 0) != 0 or libc.syscall(446, ruleset_fd, 0) != 0:
    raise RuntimeError("Cannot activate offline filesystem confinement")
os.close(ruleset_fd)
os.close(artifact_fd)
try:
    with open(forbidden_checkout_file, "rb"):
        pass
    raise RuntimeError("Offline sandbox could read checkout source")
except PermissionError:
    checkout_denied = True
os.chdir(artifact)
with open("SOURCE-AVAILABILITY", encoding="utf-8") as stream:
    availability = json.load(stream)
observations = []
for source in availability["sources"]:
    archive = source["archive"]
    if os.path.isabs(archive) or ".." in archive.split("/") or ":" in archive:
        raise RuntimeError("Source pointer escapes installed artifact: " + archive)
    with open(archive, "rb") as stream:
        checksum = "sha256:" + hashlib.sha256(stream.read()).hexdigest()
    if checksum != source["sha256"]:
        raise RuntimeError("Installed preferred-source checksum mismatch: " + archive)
    destination = "offline-preferred-source-" + source["version"]
    os.mkdir(destination)
    with tarfile.open(archive, "r:gz") as tar:
        for member in tar.getmembers():
            if os.path.isabs(member.name) or ".." in member.name.split("/") or not (member.isfile() or member.isdir()):
                raise RuntimeError("Unsafe preferred source member: " + member.name)
        tar.extractall(destination, filter="data")
    for member in source["members"]:
        with open(os.path.join(destination, member["name"]), "rb") as stream:
            actual = "sha256:" + hashlib.sha256(stream.read()).hexdigest()
        if actual != member["sha256"]:
            raise RuntimeError("Extracted preferred-source mismatch: " + member["name"])
    observations.append({"archive": archive, "sha256": checksum, "extractedFiles": len(source["members"]),
                         "preferredJavaFiles": sum(member["name"].endswith(".java") for member in source["members"]),
                         "gwtConfigurations": sum(member["name"].endswith(".gwt.xml") for member in source["members"]),
                         "networkDenied": network_denied, "checkoutDenied": checkout_denied,
                         "sandbox": "unprivileged Linux Landlock ABI 1 + seccomp socket denial"})
print(json.dumps(observations))
